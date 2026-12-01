-- Quita el requisito de MFA (aal2) en app_role() para permitir acceso sin authenticator.
create or replace function public.app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.active
    and (not public.is_locked() or p.role = 'master')
$$;

-- Asegurar permisos de service_role para insertar perfiles y bitácora (audit_log).
grant all on table public.profiles, public.audit_log to service_role;

