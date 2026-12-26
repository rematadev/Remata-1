-- Tests for usuarios/tiendas RLS and the public view perfiles_publicos:
-- each user only reads and writes their own usuarios row (telefono is private),
-- other users' names come from perfiles_publicos, tiendas are public to read
-- and only writable by their owner.
begin;
select plan(27);

-- Fixtures: seller a1 (with tienda), buyer b1, fresh users c1 and d1 without profile.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'vendedor@test.local'),
  ('00000000-0000-0000-0000-0000000000b1', 'comprador@test.local'),
  ('00000000-0000-0000-0000-0000000000c1', 'nuevo@test.local'),
  ('00000000-0000-0000-0000-0000000000d1', 'onboarding@test.local');

insert into public.usuarios (id, telefono, nombre_completo, es_vendedor) values
  ('00000000-0000-0000-0000-0000000000a1', '70000001', 'Vendedor Test', true),
  ('00000000-0000-0000-0000-0000000000b1', '70000002', 'Comprador Test', false);

insert into public.tiendas (id, usuario_id, slug) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'tienda-test');

-- perfiles_publicos: public names, never telefono.
select hasnt_column('public', 'perfiles_publicos', 'email', 'perfiles_publicos has no email column'); select is((select telefono from public.perfiles_publicos where id = '00000000-0000-0000-0000-0000000000a1'), null, 'perfiles_publicos hides telefono unless mostrar_telefono');
select columns_are('public', 'perfiles_publicos', array['id', 'nombre_completo', 'es_vendedor', 'telefono', 'ciudad', 'zona', 'foto_perfil'], 'perfiles_publicos exposes only id, nombre_completo, es_vendedor, telefono (opt-in), ciudad, zona, foto_perfil');

set local role anon;
select results_eq(
  $$select id, nombre_completo, es_vendedor from public.perfiles_publicos
    where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1') order by id$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid, 'Vendedor Test'::text, true),
           ('00000000-0000-0000-0000-0000000000b1'::uuid, 'Comprador Test'::text, false)$$,
  'anon reads public profiles'
);
select is((select count(*)::int from public.usuarios), 0, 'anon reads no usuarios rows');
select is((select count(*)::int from public.tiendas where id = '00000000-0000-0000-0000-0000000000e1'), 1, 'anon reads tiendas');
reset role;

-- A user reads only their own usuarios row, including telefono.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.usuarios where id = '00000000-0000-0000-0000-0000000000a1'), 0, 'a user cannot read another user''s usuarios row');
select results_eq(
  $$select id, telefono from public.usuarios$$,
  $$values ('00000000-0000-0000-0000-0000000000b1'::uuid, '70000002'::text)$$,
  'a user reads only their own usuarios row, telefono included'
);
select is((select count(*)::int from public.perfiles_publicos where id = '00000000-0000-0000-0000-0000000000a1'), 1, 'authenticated reads other users through perfiles_publicos');

-- Update: own row yes, another user's row affects 0 rows.
select is_empty(
  $$update public.usuarios set nombre_completo = 'Hackeado' where id = '00000000-0000-0000-0000-0000000000a1' returning id$$,
  'updating another user''s row affects 0 rows'
);
select isnt_empty(
  $$update public.usuarios set nombre_completo = 'Comprador Nuevo' where id = '00000000-0000-0000-0000-0000000000b1' returning id$$,
  'a user can update their own row'
);
select throws_ok(
  $$update public.usuarios set id = '00000000-0000-0000-0000-0000000000c1' where id = '00000000-0000-0000-0000-0000000000b1'$$,
  '42501', null, 'a user cannot move their row to another id'
);

-- No delete policy.
select is_empty(
  $$delete from public.usuarios where id = '00000000-0000-0000-0000-0000000000b1' returning id$$,
  'a user cannot delete their own usuarios row'
);

-- Tiendas: only the owner writes.
select throws_ok(
  $$insert into public.tiendas (usuario_id, slug) values ('00000000-0000-0000-0000-0000000000a1', 'tienda-ajena')$$,
  '42501', null, 'inserting a tienda for another usuario_id is denied'
);
select is_empty(
  $$update public.tiendas set slug = 'robada' where id = '00000000-0000-0000-0000-0000000000e1' returning id$$,
  'a non-owner tienda update affects 0 rows'
);
select is_empty(
  $$delete from public.tiendas where id = '00000000-0000-0000-0000-0000000000e1' returning id$$,
  'a non-owner cannot delete a tienda'
);
reset role;

select is((select nombre_completo from public.usuarios where id = '00000000-0000-0000-0000-0000000000a1'), 'Vendedor Test', 'another user''s row is unchanged');
select is((select nombre_completo from public.usuarios where id = '00000000-0000-0000-0000-0000000000b1'), 'Comprador Nuevo', 'own update is stored');
select is((select slug from public.tiendas where id = '00000000-0000-0000-0000-0000000000e1'), 'tienda-test', 'tienda slug is unchanged');
select is((select count(*)::int from public.tiendas where usuario_id = '00000000-0000-0000-0000-0000000000a1'), 1, 'denied tienda insert stores nothing');

-- Owner can update their tienda.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select isnt_empty(
  $$update public.tiendas set slug = 'tienda-nueva' where id = '00000000-0000-0000-0000-0000000000e1' returning id$$,
  'the owner can update their tienda'
);

-- Insert: own row yes, someone else's no.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select throws_ok(
  $$insert into public.usuarios (id, telefono, nombre_completo) values ('00000000-0000-0000-0000-0000000000d1', '70000004', 'Suplantado')$$,
  '42501', null, 'a user cannot insert another user''s usuarios row'
);
select lives_ok(
  $$insert into public.usuarios (id, telefono, nombre_completo) values ('00000000-0000-0000-0000-0000000000c1', '70000003', 'Nuevo Test')$$,
  'a user can insert their own usuarios row'
);
reset role;
select is((select count(*)::int from public.usuarios where id = '00000000-0000-0000-0000-0000000000d1'), 0, 'denied insert stores no row');

-- complete_vendedor_onboarding (SECURITY INVOKER) works for a fresh user.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
select results_eq(
  $$select usuario_id, telefono, es_vendedor, store_slug from public.complete_vendedor_onboarding('Vendedora Nueva', '70000005', 'tienda-nueva-d')$$,
  $$values ('00000000-0000-0000-0000-0000000000d1'::uuid, '70000005'::text, true, 'tienda-nueva-d'::text)$$,
  'complete_vendedor_onboarding succeeds for a fresh authenticated user'
);
reset role;
select is((select count(*)::int from public.usuarios where id = '00000000-0000-0000-0000-0000000000d1' and es_vendedor), 1, 'onboarding creates the usuarios row');
select is((select slug from public.tiendas where usuario_id = '00000000-0000-0000-0000-0000000000d1'), 'tienda-nueva-d', 'onboarding creates the tienda');

select * from finish();
rollback;
