-- S3 (seguridad-login T2b): reserva atómica de cada intento de login antes de
-- probar la contraseña, y purga global de intentos viejos.
-- reservar_intento_login toma un advisory lock por usuario normalizado, cuenta
-- los intentos de los últimos 15 minutos y, si hay menos de 5, inserta uno
-- (cuenta como fallo hasta que limpiar_intentos_login lo borre tras un login
-- exitoso). Con 5 o más devuelve {"bloqueado": true, "hasta": ...} sin insertar.
-- now() es fijo dentro de la transacción, así que los tiempos son exactos.
begin;
select plan(29);

select has_function('public', 'reservar_intento_login', array['text'], 'reservar_intento_login(text) exists');
select function_returns('public', 'reservar_intento_login', array['text'], 'jsonb', 'reservar_intento_login returns jsonb');
select has_function('public', 'purgar_intentos_login', array[]::text[], 'purgar_intentos_login() exists');

select is(
  (select bool_and(prosecdef and proconfig = array['search_path=""'])
   from pg_proc
   where oid in (
     'public.reservar_intento_login(text)'::regprocedure,
     'public.purgar_intentos_login()'::regprocedure
   )),
  true,
  'both functions are SECURITY DEFINER with an empty search_path'
);
select ok(
  (select prosrc like '%pg_advisory_xact_lock(%hashtextextended(''intentos_login:'' || v_nombre, 0)%'
   from pg_proc where oid = 'public.reservar_intento_login(text)'::regprocedure),
  'reservar_intento_login serializes per username with a transaction advisory lock'
);

-- Client roles cannot call them.
set local role anon;
select throws_ok($$select public.reservar_intento_login('pepe')$$, '42501', null, 'anon cannot call reservar_intento_login');
select throws_ok($$select public.purgar_intentos_login()$$, '42501', null, 'anon cannot call purgar_intentos_login');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000012a1","role":"authenticated"}', true);
select throws_ok($$select public.reservar_intento_login('pepe')$$, '42501', null, 'authenticated cannot call reservar_intento_login');
select throws_ok($$select public.purgar_intentos_login()$$, '42501', null, 'authenticated cannot call purgar_intentos_login');
reset role;

select is(has_function_privilege('service_role', 'public.reservar_intento_login(text)', 'execute'), true, 'service_role can execute reservar_intento_login');
select is(has_function_privilege('service_role', 'public.purgar_intentos_login()', 'execute'), true, 'service_role can execute purgar_intentos_login');

-- 5 reservations go through, each inserting one row; the 6th is blocked.
set local role service_role;
select is(
  (select count(*)::int
   from (select public.reservar_intento_login(' Cinco_Res ') as r from generate_series(1, 5)) s
   where s.r->'bloqueado' = 'false'::jsonb and jsonb_typeof(s.r->'id') = 'number'),
  5,
  'the first 5 reservations within 15 minutes are not blocked and return the row id'
);
reset role;
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'cinco_res'), 5, 'each reservation inserts one row (normalized username)');

set local role service_role;
select is(
  public.reservar_intento_login('CINCO_RES'),
  jsonb_build_object('bloqueado', true, 'hasta', now() + interval '15 minutes'),
  'the 6th reservation is blocked until the most recent attempt + 15 minutes'
);
reset role;
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'cinco_res'), 5, 'a blocked reservation inserts nothing');

-- The returned id is the inserted row.
set local role service_role;
select set_config('prueba.id_reservado', public.reservar_intento_login('con_id')->>'id', true);
reset role;
select is(
  current_setting('prueba.id_reservado')::bigint,
  (select max(id) from public.intentos_login where nombre_usuario = 'con_id'),
  'the returned id is the id of the inserted row'
);
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'con_id'), 1, 'one reservation, one row');

-- Rows from reservar and from the old registrar_intento_fallido count together.
set local role service_role;
select public.registrar_intento_fallido('mixto') from generate_series(1, 4);
select is((public.reservar_intento_login('mixto')->'bloqueado'), 'false'::jsonb, '4 earlier failures + this reservation = 5, not blocked');
select is((public.reservar_intento_login('mixto')->'bloqueado'), 'true'::jsonb, 'the next one is blocked');
reset role;

-- Staggered: blocked until the most recent attempt + 15 minutes.
insert into public.intentos_login (nombre_usuario, creado_en) values
  ('escalonado_res', now() - interval '14 minutes'),
  ('escalonado_res', now() - interval '13 minutes'),
  ('escalonado_res', now() - interval '12 minutes'),
  ('escalonado_res', now() - interval '11 minutes'),
  ('escalonado_res', now() - interval '10 minutes');
set local role service_role;
select is(
  public.reservar_intento_login('escalonado_res'),
  jsonb_build_object('bloqueado', true, 'hasta', now() + interval '5 minutes'),
  'blocked until the most recent attempt + 15 minutes'
);
reset role;

-- Attempts older than 15 minutes do not count.
insert into public.intentos_login (nombre_usuario, creado_en)
select 'viejos_res', now() - interval '16 minutes' from generate_series(1, 5);
set local role service_role;
select is((public.reservar_intento_login('viejos_res')->'bloqueado'), 'false'::jsonb, '5 attempts older than 15 minutes do not block');
reset role;

-- A successful login clears the reservations and unblocks.
set local role service_role;
select public.limpiar_intentos_login('cinco_res');
select is((public.reservar_intento_login('cinco_res')->'bloqueado'), 'false'::jsonb, 'limpiar_intentos_login unblocks the reservations');
reset role;

-- Global purge: only rows older than 1 day, of every username.
insert into public.intentos_login (nombre_usuario, creado_en) values
  ('purga_a', now() - interval '2 days'),
  ('purga_a', now() - interval '25 hours'),
  ('purga_a', now() - interval '23 hours'),
  ('purga_b', now() - interval '3 days'),
  ('purga_c', now() - interval '1 minute');
set local role service_role;
select ok(public.purgar_intentos_login() >= 3, 'purgar_intentos_login reports the deleted rows');
reset role;
select is((select count(*)::int from public.intentos_login where creado_en < now() - interval '1 day'), 0, 'no row older than 1 day remains');
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'purga_a'), 1, 'rows younger than 1 day stay');
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'purga_b'), 0, 'old rows of every username are deleted');
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'purga_c'), 1, 'recent rows stay');
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'cinco_res'), 1, 'current reservations stay');

-- Hourly cron job.
select is(
  (select count(*)::int from cron.job
   where jobname = 'purgar-intentos-login'
     and schedule = '0 * * * *'
     and command = 'select public.purgar_intentos_login()'),
  1,
  'pg_cron purges old attempts every hour'
);

select * from finish();
rollback;
