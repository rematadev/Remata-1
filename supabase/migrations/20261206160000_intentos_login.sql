-- S3 (seguridad-login T2): bloqueo temporal por intentos fallidos de login.
-- Keyed by normalized username (lower(btrim())), also for usernames that do not
-- exist, so the lockout never reveals which ones do. Only service_role (the
-- login server action) uses it. Known trade-off (L3): anyone can lock a
-- victim's username for 15 minutes. Re-runnable.

create table if not exists public.intentos_login (
  id bigint generated always as identity primary key,
  nombre_usuario text not null,
  creado_en timestamptz not null default now()
);

comment on table public.intentos_login is
'Intentos de login fallidos por nombre de usuario normalizado. Solo service_role, vía login_bloqueado / registrar_intento_fallido / limpiar_intentos_login.';

create index if not exists intentos_login_nombre_usuario_creado_en_idx
  on public.intentos_login (nombre_usuario, creado_en desc);

-- RLS on with no policies: client roles see nothing even if a grant reappears.
alter table public.intentos_login enable row level security;
revoke all on table public.intentos_login from public, anon, authenticated;

-- Blocked when there are >= 5 failures within the last 15 minutes. Formula:
-- blocked until (most recent failure + 15 minutes). That instant is always in
-- the future while the condition holds (the most recent failure is inside the
-- window), and once it passes every counted failure is older than 15 minutes,
-- so the condition and the returned time never disagree. The login action does
-- not register attempts made while blocked, so the block is not extended by them.
-- Returns null when not blocked.
create or replace function public.login_bloqueado(p_nombre_usuario text)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_nombre text := lower(btrim(coalesce(p_nombre_usuario, '')));
  v_cantidad integer;
  v_ultimo timestamptz;
begin
  select count(*), max(creado_en)
  into v_cantidad, v_ultimo
  from public.intentos_login
  where nombre_usuario = v_nombre
    and creado_en > now() - interval '15 minutes';

  if v_cantidad >= 5 then
    return v_ultimo + interval '15 minutes';
  end if;

  return null;
end;
$$;

create or replace function public.registrar_intento_fallido(p_nombre_usuario text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := lower(btrim(coalesce(p_nombre_usuario, '')));
begin
  -- Housekeeping: only the last 15 minutes matter; keep a day for diagnosis.
  delete from public.intentos_login
  where nombre_usuario = v_nombre
    and creado_en < now() - interval '1 day';

  insert into public.intentos_login (nombre_usuario) values (v_nombre);
end;
$$;

create or replace function public.limpiar_intentos_login(p_nombre_usuario text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.intentos_login
  where nombre_usuario = lower(btrim(coalesce(p_nombre_usuario, '')));
end;
$$;

alter function public.login_bloqueado(text) owner to postgres;
alter function public.registrar_intento_fallido(text) owner to postgres;
alter function public.limpiar_intentos_login(text) owner to postgres;

revoke all on function public.login_bloqueado(text) from public, anon, authenticated;
revoke all on function public.registrar_intento_fallido(text) from public, anon, authenticated;
revoke all on function public.limpiar_intentos_login(text) from public, anon, authenticated;

grant execute on function public.login_bloqueado(text) to service_role;
grant execute on function public.registrar_intento_fallido(text) to service_role;
grant execute on function public.limpiar_intentos_login(text) to service_role;

comment on function public.login_bloqueado(text) is
'Solo service_role: hasta cuándo está bloqueado el usuario (último fallo + 15 min) si tiene 5+ fallos en 15 min; null si no.';
comment on function public.registrar_intento_fallido(text) is
'Solo service_role: registra un login fallido del usuario (normalizado) y borra sus fallos de más de 1 día.';
comment on function public.limpiar_intentos_login(text) is
'Solo service_role: borra los fallos del usuario (normalizado) tras un login exitoso.';
