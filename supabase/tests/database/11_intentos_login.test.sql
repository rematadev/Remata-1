-- S3 (seguridad-login T2): bloqueo por intentos fallidos. intentos_login guarda
-- los fallos por nombre de usuario normalizado; solo service_role la usa, a
-- través de login_bloqueado / registrar_intento_fallido / limpiar_intentos_login.
-- 5 fallos en 15 minutos → bloqueado hasta el último fallo + 15 minutos.
-- now() es fijo dentro de la transacción, así que los tiempos son exactos.
begin;
select plan(35);

select has_table('public', 'intentos_login', 'intentos_login exists');
select col_type_is('public', 'intentos_login', 'nombre_usuario', 'text', 'nombre_usuario is text');
select col_not_null('public', 'intentos_login', 'nombre_usuario', 'nombre_usuario is not null');
select col_type_is('public', 'intentos_login', 'creado_en', 'timestamp with time zone', 'creado_en is timestamptz');
select col_default_is('public', 'intentos_login', 'creado_en', 'now()', 'creado_en defaults to now()');
select has_index('public', 'intentos_login', 'intentos_login_nombre_usuario_creado_en_idx', array['nombre_usuario', 'creado_en'], 'index on (nombre_usuario, creado_en)');
select is((select relrowsecurity from pg_class where oid = 'public.intentos_login'::regclass), true, 'RLS is enabled');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'intentos_login'), 0, 'there are no policies');

-- Client roles cannot touch the table or the functions.
set local role anon;
select throws_ok($$select * from public.intentos_login$$, '42501', null, 'anon cannot read intentos_login');
select throws_ok($$select public.login_bloqueado('pepe')$$, '42501', null, 'anon cannot call login_bloqueado');
select throws_ok($$select public.registrar_intento_fallido('pepe')$$, '42501', null, 'anon cannot call registrar_intento_fallido');
select throws_ok($$select public.limpiar_intentos_login('pepe')$$, '42501', null, 'anon cannot call limpiar_intentos_login');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000011a1","role":"authenticated"}', true);
select throws_ok($$select * from public.intentos_login$$, '42501', null, 'authenticated cannot read intentos_login');
select throws_ok($$insert into public.intentos_login (nombre_usuario) values ('pepe')$$, '42501', null, 'authenticated cannot insert into intentos_login');
select throws_ok($$select public.login_bloqueado('pepe')$$, '42501', null, 'authenticated cannot call login_bloqueado');
select throws_ok($$select public.registrar_intento_fallido('pepe')$$, '42501', null, 'authenticated cannot call registrar_intento_fallido');
select throws_ok($$select public.limpiar_intentos_login('pepe')$$, '42501', null, 'authenticated cannot call limpiar_intentos_login');
reset role;

select is(
  (select bool_and(prosecdef and proconfig = array['search_path=""'])
   from pg_proc
   where oid in (
     'public.login_bloqueado(text)'::regprocedure,
     'public.registrar_intento_fallido(text)'::regprocedure,
     'public.limpiar_intentos_login(text)'::regprocedure
   )),
  true,
  'the three functions are SECURITY DEFINER with an empty search_path'
);

-- service_role: 4 failures do not block, the 5th does.
set local role service_role;
select public.registrar_intento_fallido('cuatro_fallos') from generate_series(1, 4);
select is(public.login_bloqueado('cuatro_fallos'), null, '4 failures within 15 minutes do not block');
select public.registrar_intento_fallido('cuatro_fallos');
select is(public.login_bloqueado('cuatro_fallos'), now() + interval '15 minutes', 'the 5th failure blocks until that failure + 15 minutes');
select is(public.login_bloqueado('nadie'), null, 'a username without failures is not blocked');
reset role;

-- The block lasts until the most recent failure + 15 minutes.
insert into public.intentos_login (nombre_usuario, creado_en) values
  ('escalonado', now() - interval '14 minutes'),
  ('escalonado', now() - interval '13 minutes'),
  ('escalonado', now() - interval '12 minutes'),
  ('escalonado', now() - interval '11 minutes'),
  ('escalonado', now() - interval '10 minutes');
set local role service_role;
select is(public.login_bloqueado('escalonado'), now() + interval '5 minutes', 'blocked until the most recent failure + 15 minutes');
reset role;

-- Failures older than 15 minutes do not count.
insert into public.intentos_login (nombre_usuario, creado_en)
select 'viejos', now() - interval '16 minutes' from generate_series(1, 5);
insert into public.intentos_login (nombre_usuario, creado_en)
select 'mezcla', now() - interval '20 minutes' from generate_series(1, 3);
insert into public.intentos_login (nombre_usuario, creado_en)
select 'mezcla', now() - interval '1 minute' from generate_series(1, 4);
set local role service_role;
select is(public.login_bloqueado('viejos'), null, '5 failures older than 15 minutes do not block');
select is(public.login_bloqueado('mezcla'), null, 'only failures within the last 15 minutes count (3 old + 4 recent)');
reset role;

-- limpiar_intentos_login resets only that username.
set local role service_role;
select public.limpiar_intentos_login('Cuatro_Fallos ');
select is(public.login_bloqueado('cuatro_fallos'), null, 'limpiar_intentos_login unblocks the username');
reset role;
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'cuatro_fallos'), 0, 'limpiar_intentos_login deletes its rows');
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'escalonado'), 5, 'limpiar_intentos_login keeps other usernames');

-- Case and surrounding spaces do not matter.
set local role service_role;
select public.registrar_intento_fallido(' Pepe_Scz ') from generate_series(1, 3);
select public.registrar_intento_fallido('PEPE_SCZ') from generate_series(1, 2);
select is(public.login_bloqueado('pepe_scz'), now() + interval '15 minutes', 'failures with different case/spaces count for the same username');
select is(public.login_bloqueado('  PePe_ScZ'), now() + interval '15 minutes', 'login_bloqueado normalizes its argument');
reset role;
select is(
  (select array_agg(distinct nombre_usuario) from public.intentos_login where lower(nombre_usuario) = 'pepe_scz'),
  array['pepe_scz'],
  'stored usernames are lowercase and trimmed'
);

-- registrar_intento_fallido drops that username's rows older than 1 day.
insert into public.intentos_login (nombre_usuario, creado_en) values
  ('antiguo', now() - interval '2 days'),
  ('antiguo', now() - interval '23 hours'),
  ('otro_antiguo', now() - interval '2 days');
set local role service_role;
select public.registrar_intento_fallido('antiguo');
reset role;
select is(
  (select count(*)::int from public.intentos_login where nombre_usuario = 'antiguo' and creado_en < now() - interval '1 day'),
  0,
  'rows older than 1 day of that username are deleted'
);
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'antiguo'), 2, 'recent rows of that username stay');
select is((select count(*)::int from public.intentos_login where nombre_usuario = 'otro_antiguo'), 1, 'old rows of other usernames stay');

select is(has_function_privilege('service_role', 'public.login_bloqueado(text)', 'execute'), true, 'service_role can execute login_bloqueado');
select is(has_table_privilege('anon', 'public.intentos_login', 'select'), false, 'anon has no table privilege');

select * from finish();
rollback;
