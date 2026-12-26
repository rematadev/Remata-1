-- S1/S2/S4/S5/S6 (L4): datos de la cuenta. nombre y apellido (2-40, letras
-- con acentos/ñ/ü, espacios, apóstrofo, guion), email único sin distinguir
-- mayúsculas, ciudad de una lista fija, zona hasta 60, mostrar_telefono
-- (default false). nombre_completo = nombre || ' ' || apellido por trigger.
begin;
select plan(70);

insert into auth.users (id, email, phone) values
  ('00000000-0000-0000-0000-0000000007a1', 'd1-datos@test.local', '59179990701'),
  ('00000000-0000-0000-0000-0000000007a2', 'd2-datos@test.local', '59179990702'),
  ('00000000-0000-0000-0000-0000000007b1', 's1-datos@test.local', '59179990711'),
  ('00000000-0000-0000-0000-0000000007b2', 's2-datos@test.local', '59179990712'),
  ('00000000-0000-0000-0000-0000000007b3', 's3-datos@test.local', '59179990713'),
  ('00000000-0000-0000-0000-0000000007b4', 's4-datos@test.local', '59179990714');

insert into public.usuarios (id, telefono, nombre_completo, es_vendedor) values
  ('00000000-0000-0000-0000-0000000007a1', '77777771', 'Datos Uno', false),
  ('00000000-0000-0000-0000-0000000007a2', '77777772', 'Datos Dos', false);

-- Columnas.
select has_column('public', 'usuarios', 'nombre', 'usuarios has nombre');
select has_column('public', 'usuarios', 'apellido', 'usuarios has apellido');
select has_column('public', 'usuarios', 'email', 'usuarios has email');
select has_column('public', 'usuarios', 'ciudad', 'usuarios has ciudad');
select has_column('public', 'usuarios', 'zona', 'usuarios has zona');
select col_not_null('public', 'usuarios', 'mostrar_telefono', 'mostrar_telefono is not null');
select col_default_is('public', 'usuarios', 'mostrar_telefono', 'false', 'mostrar_telefono defaults to false');
select is(
  (select row(nombre, apellido, email, ciudad, zona, mostrar_telefono)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000007a1'),
  '(,,,,,f)',
  'existing accounts get null data and a hidden phone'
);

-- nombre / apellido.
select lives_ok($$update public.usuarios set nombre = 'María José' where id = '00000000-0000-0000-0000-0000000007a1'$$, 'nombre with accent and space is accepted');
select lives_ok($$update public.usuarios set apellido = 'O''Connor' where id = '00000000-0000-0000-0000-0000000007a1'$$, 'apellido with apostrophe is accepted');
select lives_ok($$update public.usuarios set apellido = 'Pérez-Gómez' where id = '00000000-0000-0000-0000-0000000007a1'$$, 'apellido with hyphen is accepted');
select lives_ok($$update public.usuarios set nombre = 'Ñuflo Müller' where id = '00000000-0000-0000-0000-0000000007a2'$$, 'ñ and ü are accepted');
select lives_ok($$update public.usuarios set nombre = 'Lu' where id = '00000000-0000-0000-0000-0000000007a2'$$, '2 characters is accepted');
select lives_ok($$update public.usuarios set nombre = repeat('a', 40) where id = '00000000-0000-0000-0000-0000000007a2'$$, '40 characters is accepted');
select throws_ok($$update public.usuarios set nombre = 'A' where id = '00000000-0000-0000-0000-0000000007a2'$$, '23514', null, 'nombre shorter than 2 is rejected');
select throws_ok($$update public.usuarios set nombre = repeat('a', 41) where id = '00000000-0000-0000-0000-0000000007a2'$$, '23514', null, 'nombre longer than 40 is rejected');
select throws_ok($$update public.usuarios set nombre = 'Juan3' where id = '00000000-0000-0000-0000-0000000007a2'$$, '23514', null, 'nombre with digits is rejected');
select throws_ok($$update public.usuarios set nombre = 'Ana@' where id = '00000000-0000-0000-0000-0000000007a2'$$, '23514', null, 'nombre with symbols is rejected');
select throws_ok($$update public.usuarios set nombre = '--' where id = '00000000-0000-0000-0000-0000000007a2'$$, '23514', null, 'nombre without letters is rejected');
select throws_ok($$update public.usuarios set apellido = 'X' where id = '00000000-0000-0000-0000-0000000007a2'$$, '23514', null, 'apellido shorter than 2 is rejected');
select throws_ok($$update public.usuarios set apellido = 'Rojas_1' where id = '00000000-0000-0000-0000-0000000007a2'$$, '23514', null, 'apellido with digits or underscore is rejected');
select is((select nombre from public.usuarios where id = '00000000-0000-0000-0000-0000000007a2'), repeat('a', 40), 'rejected updates leave nombre unchanged');
select lives_ok($$update public.usuarios set nombre = '  Ana  ', apellido = '  Rojas ' where id = '00000000-0000-0000-0000-0000000007a2'$$, 'surrounding spaces are allowed');
select is((select nombre || '|' || apellido from public.usuarios where id = '00000000-0000-0000-0000-0000000007a2'), 'Ana|Rojas', 'nombre and apellido are trimmed');

-- nombre_completo sincronizado.
select is((select nombre_completo from public.usuarios where id = '00000000-0000-0000-0000-0000000007a1'), 'María José Pérez-Gómez', 'nombre_completo = nombre || '' '' || apellido');
select is((select nombre_completo from public.usuarios where id = '00000000-0000-0000-0000-0000000007a2'), 'Ana Rojas', 'nombre_completo follows trimmed values');
update public.usuarios set nombre_completo = 'Otro Nombre' where id = '00000000-0000-0000-0000-0000000007a2';
select is((select nombre_completo from public.usuarios where id = '00000000-0000-0000-0000-0000000007a2'), 'Ana Rojas', 'nombre_completo cannot drift from nombre and apellido');
update public.usuarios set nombre = repeat('a', 40), apellido = repeat('b', 40) where id = '00000000-0000-0000-0000-0000000007a2';
select is((select char_length(nombre_completo) from public.usuarios where id = '00000000-0000-0000-0000-0000000007a2'), 80, 'nombre_completo is truncated to 80 characters');
update public.usuarios set nombre = 'Ana', apellido = 'Rojas' where id = '00000000-0000-0000-0000-0000000007a2';

-- email.
select lives_ok($$update public.usuarios set email = '  Ana.Rojas@Example.COM ' where id = '00000000-0000-0000-0000-0000000007a2'$$, 'a valid email is accepted');
select is((select email from public.usuarios where id = '00000000-0000-0000-0000-0000000007a2'), 'ana.rojas@example.com', 'email is trimmed and lowercased');
select throws_ok($$update public.usuarios set email = 'ana' where id = '00000000-0000-0000-0000-0000000007a1'$$, '23514', null, 'email without @ is rejected');
select throws_ok($$update public.usuarios set email = 'ana@example' where id = '00000000-0000-0000-0000-0000000007a1'$$, '23514', null, 'email without domain dot is rejected');
select throws_ok($$update public.usuarios set email = 'ana rojas@example.com' where id = '00000000-0000-0000-0000-0000000007a1'$$, '23514', null, 'email with spaces is rejected');
select throws_ok($$update public.usuarios set email = 'a@b@example.com' where id = '00000000-0000-0000-0000-0000000007a1'$$, '23514', null, 'email with two @ is rejected');
select throws_ok($$update public.usuarios set email = 'ANA.ROJAS@example.com' where id = '00000000-0000-0000-0000-0000000007a1'$$, '23505', null, 'a case variant of a taken email is rejected');
select is((select email from public.usuarios where id = '00000000-0000-0000-0000-0000000007a1'), null, 'rejected emails leave the row unchanged');

-- ciudad / zona.
select lives_ok($$update public.usuarios set ciudad = 'Santa Cruz de la Sierra' where id = '00000000-0000-0000-0000-0000000007a1'$$, 'Santa Cruz de la Sierra is accepted');
select lives_ok($$update public.usuarios set ciudad = 'Potosí' where id = '00000000-0000-0000-0000-0000000007a2'$$, 'Potosí is accepted');
select throws_ok($$update public.usuarios set ciudad = 'Santa Cruz' where id = '00000000-0000-0000-0000-0000000007a1'$$, '23514', null, 'a city outside the list is rejected');
select throws_ok($$update public.usuarios set ciudad = 'Buenos Aires' where id = '00000000-0000-0000-0000-0000000007a1'$$, '23514', null, 'a foreign city is rejected');
select lives_ok($$update public.usuarios set zona = repeat('z', 60) where id = '00000000-0000-0000-0000-0000000007a1'$$, 'zona of 60 characters is accepted');
select throws_ok($$update public.usuarios set zona = repeat('z', 61) where id = '00000000-0000-0000-0000-0000000007a1'$$, '23514', null, 'zona longer than 60 is rejected');
update public.usuarios set zona = '  Equipetrol  ' where id = '00000000-0000-0000-0000-0000000007a1';
select is((select zona from public.usuarios where id = '00000000-0000-0000-0000-0000000007a1'), 'Equipetrol', 'zona is trimmed');

-- RLS: cada uno edita solo sus propios datos.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007a1","role":"authenticated"}', true);
select lives_ok(
  $$update public.usuarios set nombre = 'Carla', apellido = 'Vaca', email = 'carla.vaca@example.com', ciudad = 'La Paz', zona = 'Sopocachi', mostrar_telefono = true
    where id = '00000000-0000-0000-0000-0000000007a1'$$,
  'a user updates their own account data'
);
select lives_ok(
  $$update public.usuarios set nombre = 'Intruso', email = 'intruso@example.com', mostrar_telefono = true
    where id = '00000000-0000-0000-0000-0000000007a2'$$,
  'updating another user runs but touches nothing'
);
reset role;
select is(
  (select row(nombre, apellido, email, ciudad, zona, mostrar_telefono, nombre_completo)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000007a1'),
  '(Carla,Vaca,carla.vaca@example.com,"La Paz",Sopocachi,t,"Carla Vaca")',
  'own-row update stores every field'
);
select is(
  (select row(nombre, email, mostrar_telefono)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000007a2'),
  '(Ana,ana.rojas@example.com,f)',
  'another user''s data is unchanged'
);

-- perfiles_publicos: teléfono solo si mostrar_telefono; ciudad y zona; nunca email.
select hasnt_column('public', 'perfiles_publicos', 'email', 'perfiles_publicos never has an email column');
select columns_are('public', 'perfiles_publicos', array['id', 'nombre_completo', 'es_vendedor', 'telefono', 'ciudad', 'zona', 'foto_perfil'], 'perfiles_publicos columns');
select is(has_table_privilege('anon', 'public.perfiles_publicos', 'select'), true, 'anon can read perfiles_publicos');
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(
  (select row(telefono, ciudad, zona, nombre_completo)::text from public.perfiles_publicos where id = '00000000-0000-0000-0000-0000000007a1'),
  '(77777771,"La Paz",Sopocachi,"Carla Vaca")',
  'anon sees the phone, ciudad and zona of a user who shows the phone'
);
select is(
  (select row(telefono, ciudad)::text from public.perfiles_publicos where id = '00000000-0000-0000-0000-0000000007a2'),
  '(,Potosí)',
  'anon does not see the phone of a user who hides it'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007a2","role":"authenticated"}', true);
select is((select telefono from public.perfiles_publicos where id = '00000000-0000-0000-0000-0000000007a1'), '77777771', 'another signed-in user sees a shown phone');
select is((select telefono from public.perfiles_publicos where id = '00000000-0000-0000-0000-0000000007a2'), null, 'the view hides even the caller''s own phone when not shown');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007a1","role":"authenticated"}', true);
update public.usuarios set mostrar_telefono = false where id = '00000000-0000-0000-0000-0000000007a1';
reset role;
set local role anon;
select is((select telefono from public.perfiles_publicos where id = '00000000-0000-0000-0000-0000000007a1'), null, 'turning mostrar_telefono off hides the phone again');
reset role;

-- Onboarding vendedor con los datos nuevos.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007b1","role":"authenticated"}', true);
select lives_ok(
  $$select * from public.complete_vendedor_onboarding(
      p_nombre_completo => 'Ignorado',
      p_telefono => '77777781',
      p_store_slug => 'tienda-datos-s1',
      p_nombre => 'Sofía',
      p_apellido => 'Añez',
      p_email => ' Sofia@Example.com',
      p_nombre_usuario => 'sofia_anez',
      p_ciudad => 'Cochabamba',
      p_zona => 'Cala Cala',
      p_mostrar_telefono => true)$$,
  'seller onboarding with the new fields succeeds'
);
reset role;
select is(
  (select row(nombre, apellido, email, ciudad, zona, mostrar_telefono, nombre_completo, nombre_usuario, es_vendedor)::text
   from public.usuarios where id = '00000000-0000-0000-0000-0000000007b1'),
  '(Sofía,Añez,sofia@example.com,Cochabamba,"Cala Cala",t,"Sofía Añez",sofia_anez,t)',
  'seller onboarding stores the new fields'
);

-- Volver a llamar con la firma vieja no borra los datos.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007b1","role":"authenticated"}', true);
select lives_ok(
  $$select * from public.complete_vendedor_onboarding('Sofía Añez', '77777781', 'tienda-datos-s1')$$,
  'the 3-argument call still works for an account with data'
);
reset role;
select is(
  (select row(nombre, apellido, email, ciudad, zona, mostrar_telefono)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000007b1'),
  '(Sofía,Añez,sofia@example.com,Cochabamba,"Cala Cala",t)',
  'an old-style call keeps the stored data'
);

-- Llamadas viejas (3 y 4 argumentos) para cuentas nuevas.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007b2","role":"authenticated"}', true);
select lives_ok(
  $$select * from public.complete_vendedor_onboarding('Vendedor Viejo', '77777782', 'tienda-datos-s2')$$,
  'the 3-argument call still works'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007b3","role":"authenticated"}', true);
select lives_ok(
  $$select * from public.complete_vendedor_onboarding('Vendedor Cuatro', '77777783', 'tienda-datos-s3', 'vendedor_cuatro')$$,
  'the 4-argument call still works'
);
reset role;
select is(
  (select row(nombre_completo, nombre, email, mostrar_telefono)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000007b2'),
  '("Vendedor Viejo",,,f)',
  'an old 3-argument call creates a profile without the new data'
);
select is(
  (select row(nombre_completo, nombre_usuario, mostrar_telefono)::text from public.usuarios where id = '00000000-0000-0000-0000-0000000007b3'),
  '("Vendedor Cuatro",vendedor_cuatro,f)',
  'an old 4-argument call stores the username'
);

-- Email repetido en el onboarding: mensaje propio.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007b4","role":"authenticated"}', true);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('X', '77777784', 'tienda-datos-s4', 'Pedro', 'Suárez', 'SOFIA@example.com')$$,
  '23505', 'Ese email ya está en uso.',
  'a taken email (any case) says "Ese email ya está en uso."'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('X', '77777784', 'tienda-datos-s4', 'Pedro', 'Suárez', 'pedro@example.com', 'sofia_anez')$$,
  '23505', 'Ese usuario ya está en uso.',
  'a taken username keeps its own message'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('X', '77777784', 'tienda-datos-s1', 'Pedro', 'Suárez', 'pedro@example.com')$$,
  '23505', 'duplicate key value violates unique constraint "tiendas_slug_key"',
  'a taken slug keeps the default message'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('X', '77777784', 'tienda-datos-s4', 'Pedro', 'Suárez', '  ')$$,
  'P0001', 'Nombre, apellido y email son obligatorios.',
  'the new signature requires nombre, apellido and email'
);
reset role;
select is((select count(*)::int from public.usuarios where id = '00000000-0000-0000-0000-0000000007b4'), 0, 'failed onboardings create no profile');

-- Privilegios del onboarding nuevo.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'complete_vendedor_onboarding'
     and (p.proconfig is distinct from array['search_path=""']
          or has_function_privilege('anon', p.oid, 'execute')
          or not has_function_privilege('authenticated', p.oid, 'execute')
          or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0))),
  0,
  'every complete_vendedor_onboarding signature: empty search_path, authenticated only'
);
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('X', '77777785', 'tienda-anon-d', 'Pedro', 'Suárez', 'anon@example.com')$$,
  '42501', null,
  'anon cannot execute the new onboarding'
);
reset role;

select * from finish();
rollback;
