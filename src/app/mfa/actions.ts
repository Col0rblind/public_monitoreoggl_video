'use server';
import { redirect } from 'next/navigation';
import { serverClient } from '@/lib/supabase';
import { audit } from '@/lib/audit';

export async function startEnroll() {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect('/login');
  const { data: f } = await sb.auth.mfa.listFactors();
  for (const x of f?.all ?? []) if (x.status === 'unverified') await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Autenticador' });
  if (error || !data) return { error: 'No se pudo iniciar la configuración' };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyMfa(_prev: { error?: string } | null, fd: FormData): Promise<{ error?: string } | null> {
  const factorId = String(fd.get('factorId') ?? '');
  const code = String(fd.get('code') ?? '').replace(/\s/g, '');
  if (!/^[0-9a-f-]{36}$/.test(factorId) || !/^\d{6}$/.test(code)) return { error: 'Código inválido' };
  const sb = await serverClient();
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
  const { data: { user } } = await sb.auth.getUser();
  if (error) { await audit(user ? { userId: user.id, email: user.email } : null, 'mfa_fail', 'auth'); return { error: 'Código incorrecto' }; }
  await audit({ userId: user!.id, email: user!.email }, 'mfa_ok', 'auth');
  redirect('/dashboard');
}

export async function logoutAction() {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  await sb.auth.signOut();
  if (user) await audit({ userId: user.id, email: user.email }, 'logout', 'auth');
  redirect('/login');
}
