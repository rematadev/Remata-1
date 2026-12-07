-- S3 (seguridad-login T2c): liberar solo la reserva de este request.
-- liberar_intento_login(p_id) borra exactamente la fila reservada por
-- reservar_intento_login (contraseña correcta con celular sin confirmar, o
-- falla temporal), sin tocar los demás intentos del mismo usuario (por ejemplo
-- fallos concurrentes de otro request).
begin;
select plan(13);

select has_function('public', 'liberar_intento_login', array['bigint'], 'liberar_intento_login(bigint) exists');
select function_returns('public', 'liberar_intento_login', array['bigint'], 'void', 'liberar_intento_login returns void');
select is(
  (select prosecdef and proconfig = array['search_path=""']
   from pg_proc where oid = 'public.liberar_intento_login(bigint)'::regprocedure),
  true,
  'liberar_intento_login is SECURITY DEFINER with an empty search_path'
);

-- Client roles cannot call it.
set local role anon;
select throws_ok($$select public.liberar_intento_login(1)$$, '42501', null, 'anon cannot call liberar_intento_login');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000013a1","role":"authenticated"}', true);
select throws_ok($$select public.liberar_intento_login(1)$$, '42501', null, 'authenticated cannot call liberar_intento_login');
reset role;

select is(has_function_privilege('service_role', 'public.liberar_intento_login(bigint)', 'execute'), true, 'service_role can execute liberar_intento_login');
select is(has_function_privilege('public', 'public.liberar_intento_login(bigint)', 'execute'), false, 'PUBLIC cannot execute liberar_intento_login');

-- Three reservations for the same username (one is this request's, the other
-- two are concurrent failures) plus one for another username.
set local role service_role;
select set_config('prueba.id_a', public.reservar_intento_login('liberar_uno')->>'id', true);
select set_config('prueba.id_propio', public.reservar_intento_login('liberar_uno')->>'id', true);
select set_config('prueba.id_c', public.reservar_intento_login('liberar_uno')->>'id', true);
select set_config('prueba.id_otro', public.reservar_intento_login('liberar_otro')->>'id', true);
select public.liberar_intento_login(current_setting('prueba.id_propio')::bigint);
reset role;

select is(
  (select count(*)::int from public.intentos_login where id = current_setting('prueba.id_propio')::bigint),
  0,
  'the given reservation is deleted'
);
select is(
  (select array_agg(id order by id) from public.intentos_login where nombre_usuario = 'liberar_uno'),
  array[current_setting('prueba.id_a')::bigint, current_setting('prueba.id_c')::bigint],
  'the other reservations of the same username stay'
);
select is(
  (select count(*)::int from public.intentos_login where id = current_setting('prueba.id_otro')::bigint),
  1,
  'reservations of other usernames stay'
);

-- Releasing an unknown or already released id is a no-op.
set local role service_role;
select lives_ok(
  format('select public.liberar_intento_login(%s)', current_setting('prueba.id_propio')),
  'releasing an already released id does not fail'
);
select lives_ok($$select public.liberar_intento_login(null)$$, 'releasing null does not fail');
reset role;
select is(
  (select count(*)::int from public.intentos_login where nombre_usuario in ('liberar_uno', 'liberar_otro')),
  3,
  'no-op releases delete nothing'
);

select * from finish();
rollback;
