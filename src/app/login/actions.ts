'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { serverClient, adminClient } from '@/lib/supabase';
import { audit, clientIp } from '@/lib/audit';
import { normalizeLoginEmail } from '@/lib/auth-utils';

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(200), password: z.string().min(1).max(200) });

export async function loginAction(fd: FormData) {
  const p = schema.safeParse({ email: normalizeLoginEmail(fd.get('email')), password: fd.get('password') });
  if (!p.success) redirect('/login?e=1');
  const { email, password } = p.data;
  const ip = await clientIp();

  // Límite de intentos: 5 por correo y 20 por IP en 15 min (usa la bitácora como contador)
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const db = adminClient();
  const base = () => db.from('audit_log').select('id', { count: 'exact', head: true }).eq('action', 'login_fail').gte('at', since);
  const [byMail, byIp] = await Promise.all([base().eq('details->>email', email), base().eq('ip', ip)]);
  if ((byMail.count ?? 0) >= 5 || (byIp.count ?? 0) >= 20) redirect('/login?e=2');

  const sb = await serverClient();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    await audit(null, 'login_fail', 'auth', undefined, { email });
    redirect('/login?e=1'); // mensaje genérico: no revela si el correo existe
  }
  await audit({ userId: data.user.id, email }, 'login_ok', 'auth');
  redirect('/dashboard');
}
