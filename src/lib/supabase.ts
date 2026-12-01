import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL!;
const ANON = process.env.SUPABASE_ANON_KEY!;

/** Cliente con la sesión del usuario (cookies HttpOnly). Respeta RLS. */
export async function serverClient() {
  const jar = await cookies();
  return createServerClient(URL, ANON, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
        try {
          list.forEach(({ name, value, options }) =>
            jar.set(name, value, { ...options, httpOnly: true, secure: true, sameSite: 'lax' }));
        } catch { /* llamado desde Server Component: lo refresca el middleware */ }
      },
    },
  });
}

/** Cliente service_role: SOLO para acciones ya validadas (usuarios, auditoría, pánico). */
export function adminClient() {
  return createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
