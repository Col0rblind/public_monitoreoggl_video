import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';

export async function middleware(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== 'production';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');

  const reqHeaders = new Headers(req.headers);
  reqHeaders.set('x-nonce', nonce);
  reqHeaders.set('content-security-policy', csp);
  let res = NextResponse.next({ request: { headers: reqHeaders } });

  const finish = (r: NextResponse) => { r.headers.set('Content-Security-Policy', csp); r.headers.set('Cache-Control', 'no-store'); return r; };
  const go = (path: string) => finish(NextResponse.redirect(new URL(path, req.url)));

  const sb = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: { headers: reqHeaders } });
        list.forEach(({ name, value, options }) =>
          res.cookies.set(name, value, { ...options, httpOnly: true, secure: true, sameSite: 'lax' }));
      },
    },
  });

  const path = req.nextUrl.pathname;
  const { data: { user } } = await sb.auth.getUser();

  if (!user) return path === '/login' ? finish(res) : go('/login');

  // Rol + bloqueo del sistema en una sola consulta
  const { data: info } = await sb.rpc('session_info');
  const kick = async (q: string) => { await sb.auth.signOut(); const r = go('/login' + q); res.cookies.getAll().forEach((c) => r.cookies.set(c)); return r; };

  if (!info || !info.active) return kick('');
  if (info.locked && info.role !== 'master') return kick('?locked=1');

  if (path === '/login' || path === '/mfa') return go('/dashboard');
  if (info.must_change_password && path !== '/account') return go('/account');

  return finish(res);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
