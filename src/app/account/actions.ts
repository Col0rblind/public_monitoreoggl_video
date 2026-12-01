'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { serverClient, adminClient } from '@/lib/supabase';
import { requireRole } from '@/lib/session';
import { audit } from '@/lib/audit';

const pw = z.string().min(12, 'Mínimo 12 caracteres').max(128)
  .regex(/[a-z]/, 'Incluye minúsculas').regex(/[A-Z]/, 'Incluye mayúsculas').regex(/\d/, 'Incluye números');

export async function changePassword(_p: { error?: string } | null, fd: FormData): Promise<{ error?: string } | null> {
  const s = await requireRole(['usuario', 'admin', 'master']);
  const a = String(fd.get('password') ?? ''), b = String(fd.get('confirm') ?? '');
  const r = pw.safeParse(a);
  if (!r.success) return { error: r.error.issues[0].message };
  if (a !== b) return { error: 'No coinciden' };
  const sb = await serverClient();
  const { error } = await sb.auth.updateUser({ password: a });
  if (error) return { error: 'No se pudo cambiar (¿es igual a la anterior?)' };
  await adminClient().from('profiles').update({ must_change_password: false }).eq('id', s.userId).neq('role', 'master');
  await audit(s, 'password_change', 'user', s.userId);
  redirect('/dashboard');
}
