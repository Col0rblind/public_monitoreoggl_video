import 'server-only';
import { redirect } from 'next/navigation';
import { serverClient } from './supabase';

export type Role = 'usuario' | 'admin' | 'master';
export type SessionInfo = {
  userId: string; email: string; fullName: string; role: Role;
  locked: boolean; mustChange: boolean; aal2: boolean;
};

export async function getSession(): Promise<SessionInfo | null> {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser(); // valida el token contra Supabase
  if (!user) return null;
  const { data } = await sb.rpc('session_info');
  if (!data || !data.active) return null;
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  return {
    userId: user.id, email: data.email, fullName: data.full_name, role: data.role,
    locked: data.locked, mustChange: data.must_change_password, aal2: aal?.currentLevel === 'aal2',
  };
}

export async function requireRole(roles: Role[]): Promise<SessionInfo> {
  const s = await getSession();
  if (!s) redirect('/login');
  if (s.locked && s.role !== 'master') redirect('/login?locked=1');
  if (!roles.includes(s.role)) redirect('/dashboard');
  return s;
}

/** Para rutas API: devuelve sesión válida o null (responder 401). */
export async function apiSession(roles: Role[] = ['usuario', 'admin', 'master']) {
  const s = await getSession();
  if (!s || !roles.includes(s.role) || (s.locked && s.role !== 'master')) return null;
  return s;
}
