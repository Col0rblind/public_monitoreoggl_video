-- =====================================================================
--  MONITOR DE EQUIPOS (captura manual) · Esquema + seguridad
--  Ejecutar completo en Supabase > SQL Editor (como rol postgres).
--  La seguridad vive AQUÍ (base de datos), no solo en la interfaz.
-- =====================================================================
begin;

create type public.app_role      as enum ('usuario', 'admin', 'master');
create type public.device_type   as enum ('MODULADOR', 'IP_QAM', 'SEP48', 'FLUSSONIC');
create type public.report_status as enum ('ok', 'unreachable', 'error');
create type public.event_kind    as enum ('incidente', 'mantenimiento', 'nota');

-- ---------- Tablas ----------
create table public.profiles (
  id                   uuid primary key references auth.users(id) on delete cascade,
  email                text not null,
  full_name            text not null default '',
  role                 public.app_role not null default 'usuario',
  active               boolean not null default true,
  must_change_password boolean not null default false,
  created_by           uuid,
  created_at           timestamptz not null default now()
);
create unique index profiles_one_master on public.profiles (role) where role = 'master';

create table public.system_state (
  id        int primary key check (id = 1),
  locked    boolean not null default false,
  locked_at timestamptz,
  locked_by uuid,
  reason    text
);
insert into public.system_state (id) values (1);

create table public.vpns (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[A-Z0-9_]{2,30}$'),
  name       text not null,
  created_at timestamptz not null default now()
);
insert into public.vpns (code, name) values ('CHIHUAHUA', 'VPN Chihuahua'), ('DGO', 'VPN Durango');

create table public.devices (
  id          uuid primary key default gen_random_uuid(),
  plaza       text not null check (length(plaza) between 1 and 60),
  device_type public.device_type not null,
  label       text not null default '' check (length(label) <= 80),
  host        text not null check (host ~ '^[A-Za-z0-9._:/-]{3,200}$'),   -- IP o URL
  vpn_id      uuid references public.vpns(id) on delete restrict,          -- VPN que se usa para entrar
  temp_op_c   numeric(5,1) check (temp_op_c between -30 and 150),          -- temperatura normal de operación
  active      boolean not null default true,
  notes       text check (length(notes) <= 500),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index devices_host_vpn_uq
  on public.devices (host, coalesce(vpn_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Solo el USUARIO del equipo (referencia). La contraseña NO se guarda en el sistema.
create table public.device_credentials (
  device_id  uuid primary key references public.devices(id) on delete cascade,
  username   text not null default '' check (username ~ '^[A-Za-z0-9._@-]{0,64}$'),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table public.reports (
  id              uuid primary key default gen_random_uuid(),
  device_id       uuid not null references public.devices(id) on delete cascade,
  report_date     date not null check (report_date >= date '2020-01-01'),
  status          public.report_status not null default 'ok',
  temperature_c   numeric(5,1) check (temperature_c between -30 and 150),   -- máxima
  temperatures    jsonb,                                                    -- {"SlotA":50,"SlotB":46,"SlotD":50}
  uptime_days     numeric(8,2) check (uptime_days between 0 and 20000),
  raw_text        text check (length(raw_text) <= 20000),                   -- texto pegado del equipo
  note            text check (length(note) <= 300),
  entered_by      uuid,
  entered_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (device_id, report_date)
);
create index reports_date_idx on public.reports (report_date);

create table public.calendar_events (
  id          uuid primary key default gen_random_uuid(),
  kind        public.event_kind not null default 'nota',
  title       text not null check (length(title) between 1 and 120),
  description text check (length(description) <= 2000),
  starts_on   date not null,
  ends_on     date not null,
  plaza       text check (length(plaza) <= 60),
  device_id   uuid references public.devices(id) on delete set null,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index calendar_events_range_idx on public.calendar_events (starts_on, ends_on);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_email text,
  action      text not null,
  entity      text,
  entity_id   text,
  ip          text,
  details     jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_action_idx on public.audit_log (action, at desc);

-- ---------- Triggers de protección ----------
create or replace function public.profiles_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'master' then raise exception 'Perfil protegido: no se puede eliminar'; end if;
    return old;
  elsif tg_op = 'UPDATE' then
    if old.role = 'master' then raise exception 'Perfil protegido: el master no se puede modificar'; end if;
    if new.role = 'master' then raise exception 'No se puede asignar el rol master'; end if;
    return new;
  else
    if new.role = 'master' and current_user not in ('postgres', 'supabase_admin') then
      raise exception 'El rol master solo se crea desde el SQL Editor';
    end if;
    return new;
  end if;
end $$;
create trigger profiles_guard_trg before insert or update or delete on public.profiles
  for each row execute function public.profiles_guard();

create or replace function public.audit_append_only() returns trigger
language plpgsql as $$ begin raise exception 'audit_log es de solo-anexar'; end $$;
create trigger audit_no_mutation before update or delete on public.audit_log
  for each row execute function public.audit_append_only();
create trigger audit_no_truncate before truncate on public.audit_log
  for each statement execute function public.audit_append_only();

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger devices_touch before update on public.devices for each row execute function public.touch_updated_at();
create trigger credentials_touch before update on public.device_credentials for each row execute function public.touch_updated_at();

-- Reportes: no fechas futuras, quién capturó SIEMPRE lo fija la base (no se puede falsear).
create or replace function public.reports_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.report_date > (now() at time zone 'America/Chihuahua')::date then
    raise exception 'No se pueden capturar fechas futuras';
  end if;
  if new.status = 'ok' and new.temperature_c is null and new.uptime_days is null then
    raise exception 'Un reporte OK necesita temperatura o uptime';
  end if;
  new.entered_by      := auth.uid();
  new.entered_by_name := (select coalesce(nullif(full_name, ''), email) from public.profiles where id = auth.uid());
  new.updated_at      := now();
  return new;
end $$;
create trigger reports_before_trg before insert or update on public.reports
  for each row execute function public.reports_before();

-- Todo cambio o borrado de un reporte queda en la bitácora con el valor anterior.
create or replace function public.reports_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb;
begin
  if tg_op = 'UPDATE' and
     (old.status, old.temperature_c, old.temperatures, old.uptime_days, old.note)
       is not distinct from (new.status, new.temperature_c, new.temperatures, new.uptime_days, new.note) then
    return new;
  end if;
  v_old := jsonb_build_object('status', old.status, 'temp', old.temperature_c, 'temps', old.temperatures, 'uptime', old.uptime_days);
  if tg_op = 'UPDATE' then
    v_new := jsonb_build_object('status', new.status, 'temp', new.temperature_c, 'temps', new.temperatures, 'uptime', new.uptime_days);
  end if;
  insert into public.audit_log (actor_id, actor_email, action, entity, entity_id, details)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()),
          'report_' || lower(tg_op), 'report', old.device_id::text,
          jsonb_build_object('date', old.report_date, 'antes', v_old, 'despues', v_new));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger reports_audit_trg after update or delete on public.reports
  for each row execute function public.reports_audit();

-- ---------- Funciones de apoyo ----------
create or replace function public.is_locked() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select locked from public.system_state where id = 1), false)
$$;

-- Rol EFECTIVO: null si la cuenta está inactiva o si el sistema está bloqueado (salvo master).
create or replace function public.app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.active
    and (not public.is_locked() or p.role = 'master')
$$;

create or replace function public.session_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('role', p.role, 'active', p.active, 'locked', public.is_locked(),
    'must_change_password', p.must_change_password, 'full_name', p.full_name, 'email', p.email)
  from public.profiles p where p.id = auth.uid()
$$;

-- ---------- BOTÓN DE PÁNICO (solo master) ----------
create or replace function public.panic_lock(p_reason text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_email text;
begin
  if public.app_role() is distinct from 'master' then raise exception 'forbidden'; end if;
  select email into v_email from public.profiles where id = auth.uid();
  update public.system_state set locked = true, locked_at = now(), locked_by = auth.uid(),
         reason = left(coalesce(p_reason, ''), 300) where id = 1;
  delete from auth.sessions where user_id <> auth.uid();   -- cierra TODAS las sesiones salvo la del master
  insert into public.audit_log (actor_id, actor_email, action, entity, details)
  values (auth.uid(), v_email, 'PANIC_LOCK', 'system', jsonb_build_object('reason', left(coalesce(p_reason, ''), 300)));
end $$;

create or replace function public.panic_unlock() returns void
language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  if public.app_role() is distinct from 'master' then raise exception 'forbidden'; end if;
  select email into v_email from public.profiles where id = auth.uid();
  update public.system_state set locked = false, locked_at = null, locked_by = null, reason = null where id = 1;
  insert into public.audit_log (actor_id, actor_email, action, entity) values (auth.uid(), v_email, 'PANIC_UNLOCK', 'system');
end $$;

create or replace function public.revoke_user_sessions(p_user uuid) returns void
language sql security definer set search_path = public, auth as $$
  delete from auth.sessions where user_id = p_user
$$;

-- ---------- RLS ----------
alter table public.profiles           enable row level security;
alter table public.system_state       enable row level security;
alter table public.vpns               enable row level security;
alter table public.devices            enable row level security;
alter table public.device_credentials enable row level security;
alter table public.reports            enable row level security;
alter table public.calendar_events    enable row level security;
alter table public.audit_log          enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or (select public.app_role()) in ('admin', 'master'));
create policy state_select on public.system_state for select to authenticated using (true);

create policy vpns_select on public.vpns for select to authenticated
  using ((select public.app_role()) in ('usuario', 'admin', 'master'));
create policy vpns_write on public.vpns for all to authenticated
  using ((select public.app_role()) = 'master') with check ((select public.app_role()) = 'master');

create policy devices_select on public.devices for select to authenticated
  using ((select public.app_role()) in ('usuario', 'admin', 'master'));
create policy devices_write on public.devices for all to authenticated
  using ((select public.app_role()) in ('admin', 'master')) with check ((select public.app_role()) in ('admin', 'master'));

create policy creds_all on public.device_credentials for all to authenticated
  using ((select public.app_role()) in ('admin', 'master')) with check ((select public.app_role()) in ('admin', 'master'));

create policy reports_select on public.reports for select to authenticated
  using ((select public.app_role()) in ('usuario', 'admin', 'master'));
create policy reports_write on public.reports for all to authenticated
  using ((select public.app_role()) in ('admin', 'master')) with check ((select public.app_role()) in ('admin', 'master'));

create policy events_select on public.calendar_events for select to authenticated
  using ((select public.app_role()) in ('usuario', 'admin', 'master'));
create policy events_write on public.calendar_events for all to authenticated
  using ((select public.app_role()) in ('admin', 'master')) with check ((select public.app_role()) in ('admin', 'master'));

create policy audit_select on public.audit_log for select to authenticated
  using ((select public.app_role()) = 'master');

-- ---------- Privilegios (anon no tiene acceso a nada) ----------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select on public.profiles, public.system_state, public.vpns, public.devices, public.device_credentials,
                public.reports, public.calendar_events, public.audit_log to authenticated;
grant insert, update, delete on public.vpns, public.devices, public.device_credentials,
                                public.reports, public.calendar_events to authenticated;

grant execute on function public.is_locked(), public.app_role(), public.session_info(),
                          public.panic_lock(text), public.panic_unlock() to authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;
grant all on table public.profiles, public.audit_log to service_role;

commit;

-- DESPUÉS: crea el usuario master en Authentication > Users y registra su perfil (ver README).
