'use server';
import { randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireRole, type Role, type SessionInfo } from '@/lib/session';
import { adminClient } from '@/lib/supabase';
import { audit } from '@/lib/audit';
import { normalizeLoginEmail } from '@/lib/auth-utils';

type Res = { error?: string; created?: { email: string; temp: string } } | null;

/** Reglas anti-escalada. master NUNCA se tocan. Admin solo gestiona 'usuario'. */
function canManage(actor: SessionInfo, target: { id: string; role: Role }) {
  if (target.id === actor.userId) return false;
  if (target.role === 'master') return false;
  if (actor.role === 'master') return true;
  return actor.role === 'admin' && target.role === 'usuario';
}
const tempPassword = () => randomBytes(15).toString('base64url') + 'aA1';

async function target(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await adminClient().from('profiles').select('id,email,role,active').eq('id', id).single();
  return data as { id: string; email: string; role: Role; active: boolean } | null;
}

export async function createUser(_p: Res, fd: FormData): Promise<Res> {
  const s = await requireRole(['admin', 'master']);
  const r = z.object({
    email: z.string().trim().toLowerCase().email().max(200),
    full_name: z.string().trim().min(1).max(100),
    role: z.enum(['usuario', 'admin']),
  }).safeParse({
    email: normalizeLoginEmail(fd.get('email')),
    full_name: fd.get('full_name'),
    role: fd.get('role'),
  });
  if (!r.success) return { error: 'Datos inválidos' };
  if (r.data.role === 'admin' && s.role !== 'master') return { error: 'Solo el master crea administradores' };

  const db = adminClient(), temp = tempPassword();
  const { data, error } = await db.auth.admin.createUser({ email: r.data.email, password: temp, email_confirm: true });
  if (error || !data.user) return { error: 'No se pudo crear (¿correo ya existe?)' };
  const { error: pe } = await db.from('profiles').upsert({
    id: data.user.id, email: r.data.email, full_name: r.data.full_name, role: r.data.role,
    must_change_password: true, created_by: s.userId }, { onConflict: 'id' });
  if (pe) { await db.auth.admin.deleteUser(data.user.id); return { error: `No se pudo crear el perfil (${pe.message})` }; }
  await audit(s, 'user_create', 'user', data.user.id, { email: r.data.email, role: r.data.role });
  revalidatePath('/usuarios');
  return { created: { email: r.data.email, temp } }; // se muestra UNA vez
}

export async function toggleActive(id: string) {
  const s = await requireRole(['admin', 'master']);
  const t = await target(id); if (!t || !canManage(s, t)) return;
  const db = adminClient();
  await db.from('profiles').update({ active: !t.active }).eq('id', id);
  if (t.active) await db.rpc('revoke_user_sessions', { p_user: id });
  await audit(s, t.active ? 'user_deactivate' : 'user_activate', 'user', id, { email: t.email });
  revalidatePath('/usuarios');
}

export async function resetPassword(id: string): Promise<Res> {
  const s = await requireRole(['admin', 'master']);
  const t = await target(id); if (!t || !canManage(s, t)) return { error: 'No permitido' };
  const db = adminClient(), temp = tempPassword();
  const { error } = await db.auth.admin.updateUserById(id, { password: temp });
  if (error) return { error: 'No se pudo restablecer' };
  await db.from('profiles').update({ must_change_password: true }).eq('id', id);
  await db.rpc('revoke_user_sessions', { p_user: id });
  await audit(s, 'user_reset_password', 'user', id, { email: t.email });
  return { created: { email: t.email, temp } };
}

export async function setRole(id: string, role: 'usuario' | 'admin') {
  const s = await requireRole(['master']); // solo el master cambia roles
  const t = await target(id); if (!t || !canManage(s, t) || !['usuario', 'admin'].includes(role)) return;
  const db = adminClient();
  await db.from('profiles').update({ role }).eq('id', id);
  await db.rpc('revoke_user_sessions', { p_user: id });
  await audit(s, 'user_role_change', 'user', id, { email: t.email, from: t.role, to: role });
  revalidatePath('/usuarios');
}

export async function deleteUser(id: string) {
  const s = await requireRole(['admin', 'master']);
  const t = await target(id); if (!t || !canManage(s, t)) return;
  const db = adminClient();
  await db.rpc('revoke_user_sessions', { p_user: id });
  await db.auth.admin.deleteUser(id);
  await audit(s, 'user_delete', 'user', id, { email: t.email });
  revalidatePath('/usuarios');
}

type EditRes = { error?: string; ok?: boolean } | null;

export async function editUser(_p: EditRes, fd: FormData): Promise<EditRes> {
  const s = await requireRole(['master']);
  const r = z.object({
    id: z.string().regex(/^[0-9a-f-]{36}$/),
    full_name: z.string().trim().min(1).max(100),
    email: z.string().trim().toLowerCase().email().max(200),
    role: z.enum(['usuario', 'admin']),
    active: z.boolean(),
    password: z.string().max(200),
  }).safeParse({
    id: fd.get('id'),
    full_name: fd.get('full_name'),
    email: normalizeLoginEmail(fd.get('email')),
    role: fd.get('role'),
    active: fd.get('active') === 'on',
    password: String(fd.get('password') ?? ''),
  });
  if (!r.success) return { error: 'Datos inválidos' };
  const { id, full_name, email, role, active, password } = r.data;
  if (password && password.length < 6) return { error: 'La contraseña debe tener al menos 6 caracteres' };

  const t = await target(id);
  if (!t || !canManage(s, t)) return { error: 'No permitido' };

  const db = adminClient();
  const emailChanged = email !== t.email;
  if (emailChanged || password) {
    const { error: authErr } = await db.auth.admin.updateUserById(id, {
      ...(emailChanged ? { email, email_confirm: true } : {}),
      ...(password ? { password } : {}),
    });
    if (authErr) return { error: 'No se pudo actualizar acceso (¿correo ya existe?)' };
  }

  const { error: profErr } = await db.from('profiles').update({
    full_name,
    email,
    role,
    active,
    ...(password ? { must_change_password: false } : {}),
  }).eq('id', id);
  if (profErr) return { error: 'No se pudo actualizar el perfil' };

  if (!active || role !== t.role || password || emailChanged) {
    await db.rpc('revoke_user_sessions', { p_user: id });
  }
  await audit(s, 'user_edit', 'user', id, {
    email,
    role,
    active,
    passwordChanged: Boolean(password),
  });
  revalidatePath('/usuarios');
  return { ok: true };
}
