-- S2 / L4: una vez elegido, el nombre de usuario no se cambia ni se borra desde
-- la app (update/upsert directo de la fila propia). Fijarlo desde null sigue
-- funcionando. complete_vendedor_onboarding solo para authenticated y con
-- search_path fijo.
begin;
select plan(18);

insert into auth.users (id, email, phone) values
  ('00000000-0000-0000-0000-0000000006a1', 'i1-inmutable@test.local', '59179990601'),
  ('00000000-0000-0000-0000-0000000006a2', 'i2-inmutable@test.local', '59179990602');

insert into public.usuarios (id, telefono, nombre_completo, es_vendedor, nombre_usuario) values
  ('00000000-0000-0000-0000-0000000006a1', '76666661', 'Inmutable Uno', false, 'inm_uno'),
  ('00000000-0000-0000-0000-0000000006a2', '76666662', 'Inmutable Dos', false, null);

-- Cambiar o borrar un usuario ya fijado: rechazado.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000006a1","role":"authenticated"}', true);
select throws_ok(
  $$update public.usuarios set nombre_usuario = 'otro_uno' where id = '00000000-0000-0000-0000-0000000006a1'$$,
  'P0001', 'El usuario no se puede cambiar.',
  'a direct update cannot change a set username'
);
select throws_ok(
  $$update public.usuarios set nombre_usuario = null where id = '00000000-0000-0000-0000-0000000006a1'$$,
  'P0001', 'El usuario no se puede cambiar.',
  'a direct update cannot clear a set username'
);
select throws_ok(
  $$insert into public.usuarios (id, telefono, nombre_completo, es_vendedor, nombre_usuario)
    values ('00000000-0000-0000-0000-0000000006a1', '76666661', 'Inmutable Uno', false, 'otro_uno')
    on conflict (id) do update set nombre_usuario = excluded.nombre_usuario$$,
  'P0001', 'El usuario no se puede cambiar.',
  'an upsert cannot change a set username'
);
select throws_ok(
  $$insert into public.usuarios (id, telefono, nombre_completo, es_vendedor, nombre_usuario)
    values ('00000000-0000-0000-0000-0000000006a1', '76666661', 'Inmutable Uno', false, null)
    on conflict (id) do update set nombre_usuario = excluded.nombre_usuario$$,
  'P0001', 'El usuario no se puede cambiar.',
  'an upsert cannot clear a set username'
);
select lives_ok(
  $$update public.usuarios set nombre_usuario = 'inm_uno', nombre_completo = 'Inmutable Uno Bis' where id = '00000000-0000-0000-0000-0000000006a1'$$,
  'rewriting the same username with other columns is allowed'
);
select lives_ok(
  $$insert into public.usuarios (id, telefono, nombre_completo, es_vendedor)
    values ('00000000-0000-0000-0000-0000000006a1', '76666661', 'Inmutable Uno', false)
    on conflict (id) do update set nombre_completo = excluded.nombre_completo$$,
  'the buyer profile upsert without nombre_usuario still works'
);
reset role;
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000006a1'), 'inm_uno', 'rejected changes leave the username unchanged');
select is((select nombre_completo from public.usuarios where id = '00000000-0000-0000-0000-0000000006a1'), 'Inmutable Uno', 'other columns stay editable');

-- Fijarlo desde null sigue funcionando.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000006a2","role":"authenticated"}', true);
select lives_ok(
  $$update public.usuarios set nombre_usuario = 'inm_dos' where id = '00000000-0000-0000-0000-0000000006a2'$$,
  'a username can be set from null'
);
reset role;
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000006a2'), 'inm_dos', 'the username set from null is stored');

-- El onboarding vendedor de una cuenta con usuario no lo pisa ni falla.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000006a1","role":"authenticated"}', true);
select lives_ok(
  $$select * from public.complete_vendedor_onboarding('Inmutable Uno', '76666661', 'tienda-inm-uno', 'otro_uno')$$,
  'seller onboarding of an account with a username succeeds'
);
reset role;
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000006a1'), 'inm_uno', 'seller onboarding keeps the existing username');

-- Conflicto de usuario distinguible del de slug.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000006a2","role":"authenticated"}', true);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('Inmutable Dos', '76666662', 'tienda-inm-uno')$$,
  '23505', 'duplicate key value violates unique constraint "tiendas_slug_key"',
  'a taken store slug names tiendas_slug_key (the username conflict says "Ese usuario ya está en uso.")'
);
reset role;

-- Privilegios de complete_vendedor_onboarding.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('Anonimo', '76666669', 'tienda-anon', 'anonimo')$$,
  '42501', null,
  'anon cannot execute complete_vendedor_onboarding'
);
reset role;
select is(
  (select bool_or(a.grantee = 0) from pg_proc p, aclexplode(p.proacl) a
   where p.oid = 'public.complete_vendedor_onboarding(text,text,text,text)'::regprocedure),
  false,
  'PUBLIC has no privilege on complete_vendedor_onboarding'
);
select is(
  has_function_privilege('anon', 'public.complete_vendedor_onboarding(text,text,text,text)', 'execute'),
  false,
  'anon has no execute on complete_vendedor_onboarding'
);
select is(
  has_function_privilege('authenticated', 'public.complete_vendedor_onboarding(text,text,text,text)', 'execute'),
  true,
  'authenticated can execute complete_vendedor_onboarding'
);
select is(
  (select proconfig from pg_proc where oid = 'public.complete_vendedor_onboarding(text,text,text,text)'::regprocedure),
  array['search_path=""'],
  'complete_vendedor_onboarding pins an empty search_path'
);

select * from finish();
rollback;
