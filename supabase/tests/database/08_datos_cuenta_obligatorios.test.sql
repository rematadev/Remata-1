-- S2/S3 (L5): la firma nueva de complete_vendedor_onboarding exige nombre,
-- apellido y email (también si llegan como null de SQL) y traduce los datos
-- inválidos a mensajes en español, sin dejar filas a medias. Las llamadas
-- viejas de 3 y 4 argumentos siguen igual.
begin;
select plan(34);

insert into auth.users (id, email, phone) values
  ('00000000-0000-0000-0000-0000000008a1', 'o1-oblig@test.local', '59179990801'),
  ('00000000-0000-0000-0000-0000000008a2', 'o2-oblig@test.local', '59179990802'),
  ('00000000-0000-0000-0000-0000000008a3', 'o3-oblig@test.local', '59179990803'),
  ('00000000-0000-0000-0000-0000000008a4', 'o4-oblig@test.local', '59179990804'),
  ('00000000-0000-0000-0000-0000000008a5', 'o5-oblig@test.local', '59179990805');

-- Cuenta con datos para comprobar que un error no pisa lo guardado.
insert into public.usuarios (id, telefono, nombre_completo, es_vendedor, nombre, apellido, email, ciudad) values
  ('00000000-0000-0000-0000-0000000008a5', '77777805', 'Lia Paz', false, 'Lía', 'Paz', 'lia.paz@example.com', 'Sucre');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a1","role":"authenticated"}', true);

-- Obligatorios: null de SQL o en blanco, en cualquiera de los tres.
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'Ana Rojas', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => null, p_apellido => 'Rojas', p_email => 'ana.oblig@example.com')$$,
  'P0001', 'Nombre, apellido y email son obligatorios.',
  'a null nombre is rejected (no fallback to the old signature)'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'Ana Rojas', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => 'Ana', p_apellido => null, p_email => 'ana.oblig@example.com')$$,
  'P0001', 'Nombre, apellido y email son obligatorios.',
  'a null apellido is rejected'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'Ana Rojas', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => 'Ana', p_apellido => 'Rojas', p_email => null)$$,
  'P0001', 'Nombre, apellido y email son obligatorios.',
  'a null email is rejected'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'Ana Rojas', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => null, p_apellido => null, p_email => null)$$,
  'P0001', 'Nombre, apellido y email son obligatorios.',
  'all three null are rejected'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'Ana Rojas', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => '   ', p_apellido => 'Rojas', p_email => 'ana.oblig@example.com')$$,
  'P0001', 'Nombre, apellido y email son obligatorios.',
  'a blank nombre is rejected'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('Ana Rojas', '77777801', 'tienda-oblig-1', null::text, null::text, null::text)$$,
  'P0001', 'Nombre, apellido y email son obligatorios.',
  'positional nulls on the 6-argument call are rejected'
);

-- Datos inválidos: mensajes estables en español.
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => 'Juan3', p_apellido => 'Rojas', p_email => 'ana.oblig@example.com')$$,
  '23514', 'Revisá tu nombre.',
  'an invalid nombre says "Revisá tu nombre."'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => 'A', p_apellido => 'Rojas', p_email => 'ana.oblig@example.com')$$,
  '23514', 'Revisá tu nombre.',
  'a one-letter nombre says "Revisá tu nombre."'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => 'Ana', p_apellido => 'R', p_email => 'ana.oblig@example.com')$$,
  '23514', 'Revisá tu apellido.',
  'an invalid apellido says "Revisá tu apellido."'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => 'Ana', p_apellido => 'Rojas', p_email => 'ana@example')$$,
  '23514', 'Ingresá un email válido.',
  'an invalid email says "Ingresá un email válido."'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => 'Ana', p_apellido => 'Rojas', p_email => 'ana.oblig@example.com',
      p_ciudad => 'Buenos Aires')$$,
  '23514', 'Elegí una ciudad de la lista.',
  'a city outside the list says "Elegí una ciudad de la lista."'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777801', p_store_slug => 'tienda-oblig-1',
      p_nombre => 'Ana', p_apellido => 'Rojas', p_email => 'ana.oblig@example.com',
      p_zona => repeat('z', 61))$$,
  '23514', 'La zona puede tener hasta 60 caracteres.',
  'a zona longer than 60 says "La zona puede tener hasta 60 caracteres."'
);
reset role;
select is((select count(*)::int from public.usuarios where id = '00000000-0000-0000-0000-0000000008a1'), 0, 'rejected onboardings leave no usuarios row');
select is((select count(*)::int from public.tiendas where usuario_id = '00000000-0000-0000-0000-0000000008a1'), 0, 'rejected onboardings leave no tiendas row');

-- Un error sobre una cuenta existente no cambia lo guardado.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a5","role":"authenticated"}', true);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777805', p_store_slug => 'tienda-oblig-5',
      p_nombre => 'Lía', p_apellido => 'Paz', p_email => 'lia.paz@example.com',
      p_ciudad => 'Santa Cruz')$$,
  '23514', 'Elegí una ciudad de la lista.',
  'an invalid city on an existing account is rejected'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777805', p_store_slug => 'tienda-oblig-5',
      p_nombre => null, p_apellido => null, p_email => null)$$,
  'P0001', 'Nombre, apellido y email son obligatorios.',
  'null data on an existing account is rejected instead of keeping the stored values'
);
reset role;
select is(
  (select row(nombre, apellido, email, ciudad, es_vendedor)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000008a5'),
  '(Lía,Paz,lia.paz@example.com,Sucre,f)',
  'a rejected onboarding leaves the existing account unchanged'
);
select is((select count(*)::int from public.tiendas where usuario_id = '00000000-0000-0000-0000-0000000008a5'), 0, 'a rejected onboarding creates no tienda for an existing account');

-- Los mensajes de unicidad siguen iguales.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a2","role":"authenticated"}', true);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777802', p_store_slug => 'tienda-oblig-2',
      p_nombre => 'Pedro', p_apellido => 'Suárez', p_email => 'LIA.PAZ@example.com')$$,
  '23505', 'Ese email ya está en uso.',
  'a taken email still says "Ese email ya está en uso."'
);

-- Alta válida con la firma nueva.
select lives_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'Ignorado', p_telefono => '77777802', p_store_slug => 'tienda-oblig-2',
      p_nombre => ' Pedro ', p_apellido => 'Suárez', p_email => ' Pedro.Suarez@Example.com ',
      p_nombre_usuario => 'pedro_s', p_ciudad => 'Santa Cruz de la Sierra', p_zona => ' Equipetrol ',
      p_mostrar_telefono => false)$$,
  'a complete onboarding with the new signature succeeds'
);
reset role;
select is(
  (select row(nombre, apellido, email, ciudad, zona, mostrar_telefono, nombre_completo, nombre_usuario, es_vendedor)::text
   from public.usuarios where id = '00000000-0000-0000-0000-0000000008a2'),
  '(Pedro,Suárez,pedro.suarez@example.com,"Santa Cruz de la Sierra",Equipetrol,f,"Pedro Suárez",pedro_s,t)',
  'the new signature stores every field'
);
select is((select slug from public.tiendas where usuario_id = '00000000-0000-0000-0000-0000000008a2'), 'tienda-oblig-2', 'the new signature creates the tienda');

-- Firmas viejas: siguen funcionando sin datos de la cuenta.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a3","role":"authenticated"}', true);
select lives_ok(
  $$select * from public.complete_vendedor_onboarding('Vendedor Tres', '77777803', 'tienda-oblig-3')$$,
  'the 3-argument call still works'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a4","role":"authenticated"}', true);
select lives_ok(
  $$select * from public.complete_vendedor_onboarding('Vendedor Cuatro', '77777804', 'tienda-oblig-4', 'vendedor_oblig4')$$,
  'the 4-argument call still works'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a2","role":"authenticated"}', true);
select lives_ok(
  $$select * from public.complete_vendedor_onboarding('Pedro Suárez', '77777802', 'tienda-oblig-2')$$,
  'the 3-argument call works on an account with data'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('X', '77777802', 'tienda-oblig-2')$$,
  'P0001', 'nombre_completo must have between 3 and 80 characters',
  'the 3-argument call keeps its own validation'
);
reset role;
select is(
  (select row(nombre_completo, nombre, apellido, email, es_vendedor)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000008a3'),
  '("Vendedor Tres",,,,t)',
  'an old 3-argument call creates a profile without account data'
);
select is(
  (select row(nombre_completo, nombre_usuario, es_vendedor)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000008a4'),
  '("Vendedor Cuatro",vendedor_oblig4,t)',
  'an old 4-argument call stores the username'
);
select is(
  (select row(nombre, apellido, email, ciudad, zona)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000008a2'),
  '(Pedro,Suárez,pedro.suarez@example.com,"Santa Cruz de la Sierra",Equipetrol)',
  'an old-style call keeps the stored account data'
);

-- Privilegios: cada firma pública solo para authenticated/service_role; el
-- helper interno no se expone por la API ni a anon.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'complete_vendedor_onboarding'),
  2,
  'there are exactly two public signatures'
);
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'complete_vendedor_onboarding'
     and (p.proconfig is distinct from array['search_path=""']
          or has_function_privilege('anon', p.oid, 'execute')
          or not has_function_privilege('authenticated', p.oid, 'execute')
          or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0))),
  0,
  'every public signature: empty search_path, authenticated only'
);
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname = 'completar_onboarding_vendedor'
     and p.proconfig is not distinct from array['search_path=""']
     and not has_function_privilege('anon', p.oid, 'execute')
     and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)),
  1,
  'the internal helper lives outside public, with empty search_path and no anon/public execute'
);
select is(has_schema_privilege('anon', 'private', 'usage'), false, 'anon has no usage on the private schema');
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'X', p_telefono => '77777809', p_store_slug => 'tienda-anon-o',
      p_nombre => 'Pedro', p_apellido => 'Suárez', p_email => 'anon.oblig@example.com')$$,
  '42501', null,
  'anon cannot execute the new onboarding'
);
reset role;

select * from finish();
rollback;
