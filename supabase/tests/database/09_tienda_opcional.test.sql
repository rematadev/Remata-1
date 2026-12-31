-- S3 (tienda-opcional T1): un usuario puede publicar productos y subastas sin
-- tienda; si indica una tienda, tiene que ser suya; borrar una tienda conserva
-- sus productos (tienda_id queda en null).
begin;
select plan(16);

-- Isolate from demo seed data (rolled back at the end).
update public.subastas set estado = 'cancelada' where estado = 'activa';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009a1', 'sin-tienda@test.local'),
  ('00000000-0000-0000-0000-0000000009a2', 'con-tienda@test.local'),
  ('00000000-0000-0000-0000-0000000009b1', 'comprador-09@test.local');

insert into public.usuarios (id, telefono, nombre_completo, es_vendedor) values
  ('00000000-0000-0000-0000-0000000009a1', '70000901', 'Sin Tienda', false),
  ('00000000-0000-0000-0000-0000000009a2', '70000902', 'Con Tienda', true),
  ('00000000-0000-0000-0000-0000000009b1', '70000903', 'Comprador Nueve', false);

insert into public.tiendas (id, usuario_id, slug) values
  ('00000000-0000-0000-0000-0000000009c2', '00000000-0000-0000-0000-0000000009a2', 'tienda-nueve');

update auth.users set phone_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000009a1';
insert into storage.objects(bucket_id, name) values ('fotos-productos', '00000000-0000-0000-0000-0000000009a1/bbbbbbbb-0000-0000-0000-000000000001.jpg');

-- Schema
select col_is_null('public', 'productos', 'tienda_id', 'productos.tienda_id is nullable');
select is(
  (select confdeltype::text from pg_constraint
    where conrelid = 'public.productos'::regclass and contype = 'f'
      and conkey = array[(select attnum from pg_attribute where attrelid = 'public.productos'::regclass and attname = 'tienda_id')]),
  'n', 'productos.tienda_id FK is on delete set null'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009a1","role":"authenticated","iss":"https://proyecto.supabase.co/auth/v1"}', true);

-- A user without a store publishes a product and an auction.
select lives_ok(
  $$insert into public.productos (id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base, fotos) values
    ('00000000-0000-0000-0000-000000000901', '00000000-0000-0000-0000-0000000009a1', 'otros', 'otros-otros', 'Producto sin tienda', 'buen_estado', 'en_subasta', 100, '["https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/00000000-0000-0000-0000-0000000009a1/bbbbbbbb-0000-0000-0000-000000000001.jpg"]')$$,
  'a user can insert a product without tienda_id'
);
select is((select tienda_id from public.productos where id = '00000000-0000-0000-0000-000000000901'), null, 'the product has no store');
select lives_ok(
  $$insert into public.subastas (id, producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en) values
    ('00000000-0000-0000-0000-000000000911', '00000000-0000-0000-0000-000000000901', '00000000-0000-0000-0000-0000000009a1', 'activa', 100, 10, now(), now() + interval '1 hour')$$,
  'a user without a store can create an auction for the product'
);

-- Someone else's store is rejected, also via direct authenticated insert.
select throws_ok(
  $$insert into public.productos (id, tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base) values
    ('00000000-0000-0000-0000-000000000902', '00000000-0000-0000-0000-0000000009c2', '00000000-0000-0000-0000-0000000009a1', 'otros', 'otros-otros', 'Producto tienda ajena', 'buen_estado', 'borrador', 100)$$,
  '23514', 'La tienda no pertenece al vendedor.',
  'authenticated insert with someone else''s store is rejected'
);
select is((select count(*)::int from public.productos where id = '00000000-0000-0000-0000-000000000902'), 0, 'the rejected insert leaves no row');

-- Moving an own product into someone else's store is rejected too.
select throws_ok(
  $$update public.productos set tienda_id = '00000000-0000-0000-0000-0000000009c2' where id = '00000000-0000-0000-0000-000000000901'$$,
  '23514', 'La tienda no pertenece al vendedor.',
  'update to someone else''s store is rejected'
);
reset role;

-- Also enforced for privileged inserts (trigger, not only RLS).
select throws_ok(
  $$insert into public.productos (id, tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base) values
    ('00000000-0000-0000-0000-000000000903', '00000000-0000-0000-0000-0000000009c2', '00000000-0000-0000-0000-0000000009a1', 'otros', 'otros-otros', 'Producto tienda ajena 2', 'buen_estado', 'borrador', 100)$$,
  '23514', 'La tienda no pertenece al vendedor.',
  'privileged insert with someone else''s store is rejected'
);

-- Own store works.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009a2","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.productos (id, tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base) values
    ('00000000-0000-0000-0000-000000000904', '00000000-0000-0000-0000-0000000009c2', '00000000-0000-0000-0000-0000000009a2', 'otros', 'otros-otros', 'Producto tienda propia', 'buen_estado', 'borrador', 100)$$,
  'a seller can insert a product in their own store'
);
reset role;

-- Deleting a store keeps its products with tienda_id null.
delete from public.tiendas where id = '00000000-0000-0000-0000-0000000009c2';
select is((select count(*)::int from public.productos where id = '00000000-0000-0000-0000-000000000904'), 1, 'deleting the store keeps its product');
select is((select tienda_id from public.productos where id = '00000000-0000-0000-0000-000000000904'), null, 'the kept product has tienda_id null');

-- End-to-end on the product without store: bid + close -> order.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b1","role":"authenticated"}', true);
select is(
  (public.procesar_puja('00000000-0000-0000-0000-000000000911', '00000000-0000-0000-0000-0000000009b1', 110) ->> 'ok'),
  'true', 'a bid on an auction without store is accepted'
);
reset role;

update public.subastas set finaliza_en = now() - interval '1 second', inicia_en = now() - interval '1 hour' where id = '00000000-0000-0000-0000-000000000911';
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000000911'), 1, 'the auction without store closes');
select results_eq(
  $$select comprador_id, vendedor_id, monto from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000911'$$,
  $$values ('00000000-0000-0000-0000-0000000009b1'::uuid, '00000000-0000-0000-0000-0000000009a1'::uuid, 110.00::numeric(12,2))$$,
  'the order is created for the winner at the binding price'
);
select is((select estado::text from public.productos where id = '00000000-0000-0000-0000-000000000901'), 'reservado', 'the product without store becomes reservado');

select * from finish();
rollback;
