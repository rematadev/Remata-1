-- S2: cada cuenta (compradora o vendedora) tiene un nombre de usuario único,
-- 3-20 caracteres [a-z0-9_], guardado en minúsculas. La disponibilidad es
-- pública; el teléfono de un usuario solo lo resuelve service_role.
begin;
select plan(47);

-- Fixtures: u1 (con perfil), u2 (comprador sin usuario), u3 (sin perfil),
-- s1/s2/s3 (onboarding vendedor), b3 (comprador nuevo por upsert directo).
insert into auth.users (id, email, phone) values
  ('00000000-0000-0000-0000-0000000005a1', 'u1-nombre@test.local', '59179990501'),
  ('00000000-0000-0000-0000-0000000005a2', 'u2-nombre@test.local', '59179990502'),
  ('00000000-0000-0000-0000-0000000005a3', 'u3-nombre@test.local', '59179990503'),
  ('00000000-0000-0000-0000-0000000005b1', 's1-nombre@test.local', '59179990511'),
  ('00000000-0000-0000-0000-0000000005b2', 's2-nombre@test.local', '59179990512'),
  ('00000000-0000-0000-0000-0000000005b3', 's3-nombre@test.local', '59179990513'),
  ('00000000-0000-0000-0000-0000000005c3', 'b3-nombre@test.local', '59179990523');

insert into public.usuarios (id, telefono, nombre_completo, es_vendedor) values
  ('00000000-0000-0000-0000-0000000005a1', '71111111', 'Usuario Uno', false),
  ('00000000-0000-0000-0000-0000000005a2', '72222222', 'Usuario Dos', false);

-- Columna y formato.
select has_column('public', 'usuarios', 'nombre_usuario', 'usuarios has nombre_usuario');
select col_is_null('public', 'usuarios', 'nombre_usuario', 'nombre_usuario is nullable (existing accounts have none)');
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000005a2'), null, 'a profile without nombre_usuario is allowed');

select throws_ok(
  $$update public.usuarios set nombre_usuario = 'Diego_Scz' where id = '00000000-0000-0000-0000-0000000005a1'$$,
  '23514', null, 'uppercase nombre_usuario is rejected'
);
select throws_ok(
  $$update public.usuarios set nombre_usuario = 'ab' where id = '00000000-0000-0000-0000-0000000005a1'$$,
  '23514', null, 'nombre_usuario shorter than 3 is rejected'
);
select throws_ok(
  $$update public.usuarios set nombre_usuario = 'abcdefghijklmnopqrstu' where id = '00000000-0000-0000-0000-0000000005a1'$$,
  '23514', null, 'nombre_usuario longer than 20 is rejected'
);
select throws_ok(
  $$update public.usuarios set nombre_usuario = 'diego scz' where id = '00000000-0000-0000-0000-0000000005a1'$$,
  '23514', null, 'nombre_usuario with spaces is rejected'
);
select throws_ok(
  $$update public.usuarios set nombre_usuario = 'diego-scz' where id = '00000000-0000-0000-0000-0000000005a1'$$,
  '23514', null, 'nombre_usuario with a dash is rejected'
);
select lives_ok(
  $$update public.usuarios set nombre_usuario = 'diego_scz' where id = '00000000-0000-0000-0000-0000000005a1'$$,
  'a valid nombre_usuario is stored'
);
select lives_ok(
  $$update public.usuarios set nombre_usuario = 'abcdefghijklmnopqrst' where id = '00000000-0000-0000-0000-0000000005a2'$$,
  '20 characters is accepted'
);
update public.usuarios set nombre_usuario = null where id = '00000000-0000-0000-0000-0000000005a2';

-- Unicidad (sin distinguir mayúsculas: solo se guardan minúsculas).
select throws_ok(
  $$update public.usuarios set nombre_usuario = 'diego_scz' where id = '00000000-0000-0000-0000-0000000005a2'$$,
  '23505', null, 'a duplicate nombre_usuario is rejected'
);
select throws_ok(
  $$update public.usuarios set nombre_usuario = 'DIEGO_SCZ' where id = '00000000-0000-0000-0000-0000000005a2'$$,
  '23514', null, 'a case variant of a taken nombre_usuario cannot be stored'
);
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000005a2'), null, 'rejected updates leave the row unchanged');

-- nombre_usuario_disponible: pública, solo devuelve boolean.
select function_returns('public', 'nombre_usuario_disponible', array['text'], 'boolean', 'nombre_usuario_disponible returns boolean only');
set local role anon;
select is(public.nombre_usuario_disponible('libre_1'), true, 'anon: free username is available');
select is(public.nombre_usuario_disponible('diego_scz'), false, 'anon: taken username is not available');
select is(public.nombre_usuario_disponible('  DIEGO_SCZ '), false, 'anon: availability normalizes case and spaces');
select is(public.nombre_usuario_disponible('ab'), false, 'anon: too short is not available');
select is(public.nombre_usuario_disponible('con espacio'), false, 'anon: invalid format is not available');
select is(public.nombre_usuario_disponible(null), false, 'anon: null is not available');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a2","role":"authenticated"}', true);
select is(public.nombre_usuario_disponible('libre_1'), true, 'authenticated can check availability');
reset role;

-- telefono_de_usuario: solo service_role.
set local role service_role;
select is(public.telefono_de_usuario('diego_scz'), '59179990501', 'service_role resolves the auth phone of a username');
select is(public.telefono_de_usuario(' Diego_SCZ '), '59179990501', 'telefono_de_usuario normalizes case and spaces');
select is(public.telefono_de_usuario('no_existe'), null, 'unknown username resolves to null');
reset role;
set local role anon;
select throws_ok($$select public.telefono_de_usuario('diego_scz')$$, '42501', null, 'anon cannot call telefono_de_usuario');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a2","role":"authenticated"}', true);
select throws_ok($$select public.telefono_de_usuario('diego_scz')$$, '42501', null, 'authenticated cannot call telefono_de_usuario');
reset role;

-- establecer_nombre_usuario: solo la fila propia y solo si no tiene usuario.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a2","role":"authenticated"}', true);
select is(
  public.establecer_nombre_usuario('Mal Nombre'),
  jsonb_build_object('ok', false, 'error', 'El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.'),
  'invalid format returns the format error'
);
select is(
  public.establecer_nombre_usuario('DIEGO_SCZ'),
  jsonb_build_object('ok', false, 'error', 'Ese usuario ya está en uso.'),
  'taken username (any case) returns the taken error'
);
reset role;
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000005a2'), null, 'errors leave the row unchanged');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a2","role":"authenticated"}', true);
select is(
  public.establecer_nombre_usuario(' Comprador_2 '),
  jsonb_build_object('ok', true, 'nombre_usuario', 'comprador_2'),
  'a free username is set normalized'
);
select is(
  public.establecer_nombre_usuario('otro_nombre'),
  jsonb_build_object('ok', false, 'error', 'Tu cuenta ya tiene un usuario.'),
  'an account with a username cannot set another one'
);
reset role;
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000005a2'), 'comprador_2', 'already-set error leaves the username unchanged');
select is((select count(*)::int from public.usuarios where nombre_usuario = 'otro_nombre'), 0, 'already-set error stores nothing');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a3","role":"authenticated"}', true);
select is(
  public.establecer_nombre_usuario('sin_perfil'),
  jsonb_build_object('ok', false, 'error', 'Primero completa tu perfil.'),
  'a user without profile gets an error'
);
reset role;
select is((select count(*)::int from public.usuarios where id = '00000000-0000-0000-0000-0000000005a3'), 0, 'no profile row is created');

set local role anon;
select throws_ok($$select public.establecer_nombre_usuario('anonimo')$$, '42501', null, 'anon cannot call establecer_nombre_usuario');
reset role;

-- Onboarding vendedor con usuario.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005b1","role":"authenticated"}', true);
select results_eq(
  $$select usuario_id, es_vendedor, store_slug from public.complete_vendedor_onboarding('Vendedor Uno', '74444441', 'tienda-s1', ' Vendedor_S1 ')$$,
  $$values ('00000000-0000-0000-0000-0000000005b1'::uuid, true, 'tienda-s1'::text)$$,
  'seller onboarding with username succeeds'
);
reset role;
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000005b1'), 'vendedor_s1', 'seller onboarding stores the normalized username');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005b3","role":"authenticated"}', true);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('Vendedor Tres', '74444443', 'tienda-s3', 'mal nombre')$$,
  'P0001', 'El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.',
  'seller onboarding rejects an invalid username'
);
select throws_ok(
  $$select * from public.complete_vendedor_onboarding('Vendedor Tres', '74444443', 'tienda-s3', 'DIEGO_SCZ')$$,
  '23505', 'Ese usuario ya está en uso.',
  'seller onboarding rejects a taken username'
);
reset role;
select is((select count(*)::int from public.usuarios where id = '00000000-0000-0000-0000-0000000005b3'), 0, 'rejected onboarding stores no usuarios row');
select is((select count(*)::int from public.tiendas where usuario_id = '00000000-0000-0000-0000-0000000005b3'), 0, 'rejected onboarding stores no tienda');

-- El llamado viejo de 3 argumentos sigue funcionando.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005b2","role":"authenticated"}', true);
select results_eq(
  $$select usuario_id, es_vendedor, store_slug from public.complete_vendedor_onboarding('Vendedor Dos', '74444442', 'tienda-s2')$$,
  $$values ('00000000-0000-0000-0000-0000000005b2'::uuid, true, 'tienda-s2'::text)$$,
  'the 3-argument onboarding call still works'
);
reset role;
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000005b2'), null, '3-argument onboarding leaves nombre_usuario empty');

-- Comprador: upsert directo de la fila propia bajo RLS con nombre_usuario.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005c3","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.usuarios (id, telefono, nombre_completo, es_vendedor, nombre_usuario)
    values ('00000000-0000-0000-0000-0000000005c3', '75555553', 'Comprador Tres', false, 'comprador_3')
    on conflict (id) do update set nombre_usuario = excluded.nombre_usuario$$,
  'a buyer stores their own username on profile creation'
);
reset role;
select is((select nombre_usuario from public.usuarios where id = '00000000-0000-0000-0000-0000000005c3'), 'comprador_3', 'buyer username is stored');

-- perfiles_publicos sigue sin exponer nombre_usuario.
select hasnt_column('public', 'perfiles_publicos', 'nombre_usuario', 'perfiles_publicos does not expose nombre_usuario');

select * from finish();
rollback;
