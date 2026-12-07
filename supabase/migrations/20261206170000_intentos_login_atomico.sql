-- S3 (seguridad-login T2b): bloqueo sin carrera + purga global.
-- 1. reservar_intento_login counts each attempt BEFORE the password is tried.
--    The check-then-act of login_bloqueado + registrar_intento_fallido let
--    parallel requests exceed 5 tries; here each call takes a transaction
--    advisory lock per normalized username, so calls for the same username
--    serialize and at most 5 can be reserved per 15-minute window. A reserved
--    row counts as a failure until a successful login clears it
--    (limpiar_intentos_login, unchanged).
-- 2. purgar_intentos_login deletes rows older than 1 day for every username
--    (username spraying would otherwise grow the table forever); pg_cron runs
--    it hourly.
-- login_bloqueado / registrar_intento_fallido stay for compatibility; the app
-- no longer calls them. Re-runnable.

create or replace function public.reservar_intento_login(p_nombre_usuario text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_nombre text := lower(btrim(coalesce(p_nombre_usuario, '')));
  v_cantidad integer;
  v_ultimo timestamptz;
  v_id bigint;
begin
  -- Released at the end of the caller's transaction (one PostgREST request).
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('intentos_login:' || v_nombre, 0)
  );

  select count(*), max(creado_en)
  into v_cantidad, v_ultimo
  from public.intentos_login
  where nombre_usuario = v_nombre
    and creado_en > now() - interval '15 minutes';

  -- Same formula as login_bloqueado: blocked until the most recent attempt +
  -- 15 minutes. A blocked call inserts nothing, so it does not extend the block.
  if v_cantidad >= 5 then
    return jsonb_build_object('bloqueado', true, 'hasta', v_ultimo + interval '15 minutes');
  end if;

  insert into public.intentos_login (nombre_usuario)
  values (v_nombre)
  returning id into v_id;

  return jsonb_build_object('bloqueado', false, 'id', v_id);
end;
$$;

create or replace function public.purgar_intentos_login()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_borradas integer;
begin
  delete from public.intentos_login
  where creado_en < now() - interval '1 day';

  get diagnostics v_borradas = row_count;
  return v_borradas;
end;
$$;

alter function public.reservar_intento_login(text) owner to postgres;
alter function public.purgar_intentos_login() owner to postgres;

revoke all on function public.reservar_intento_login(text) from public, anon, authenticated;
revoke all on function public.purgar_intentos_login() from public, anon, authenticated;

grant execute on function public.reservar_intento_login(text) to service_role;
grant execute on function public.purgar_intentos_login() to service_role;

comment on function public.reservar_intento_login(text) is
'Solo service_role: reserva un intento de login del usuario (normalizado) antes de probar la contraseña. Con 5+ intentos en 15 min devuelve {"bloqueado": true, "hasta": último + 15 min} sin insertar; si no, inserta y devuelve {"bloqueado": false, "id": ...}. Serializa por usuario con advisory lock.';
comment on function public.purgar_intentos_login() is
'Solo service_role / postgres (pg_cron cada hora): borra los intentos de login de más de 1 día de todos los usuarios. Devuelve cuántos borró.';
comment on table public.intentos_login is
'Intentos de login por nombre de usuario normalizado (cuentan como fallos hasta un login exitoso). Solo service_role, vía reservar_intento_login / limpiar_intentos_login; purga horaria con purgar_intentos_login.';

-- Hourly. On hosted Supabase pg_cron must be enabled in
-- Database → Extensions if this statement is not allowed.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'purgar-intentos-login',
  '0 * * * *',
  $$select public.purgar_intentos_login()$$
);
