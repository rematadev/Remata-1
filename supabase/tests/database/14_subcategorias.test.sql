-- S2-S4 (subcategorias T1): taxonomía de dos niveles. Cada producto tiene una
-- subcategoría obligatoria que pertenece a su categoría; los productos
-- existentes pasan a "<categoria>-otros"; lectura pública como categorias.
begin;
select plan(23);

-- Schema
select has_table('public', 'subcategorias', 'subcategorias table exists');
select col_is_pk('public', 'subcategorias', 'id', 'subcategorias.id is the primary key');
select col_not_null('public', 'subcategorias', 'categoria_id', 'subcategorias.categoria_id is not null');
select col_not_null('public', 'subcategorias', 'nombre', 'subcategorias.nombre is not null');
select fk_ok('public', 'subcategorias', 'categoria_id', 'public', 'categorias', 'id', 'subcategorias.categoria_id references categorias');
select col_not_null('public', 'productos', 'subcategoria_id', 'productos.subcategoria_id is not null');
select fk_ok(
  'public', 'productos', array['categoria_id', 'subcategoria_id']::name[],
  'public', 'subcategorias', array['categoria_id', 'id']::name[],
  'productos (categoria_id, subcategoria_id) references subcategorias (categoria_id, id)'
);
select ok(
  exists (
    select 1 from pg_index i
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
    where i.indrelid = 'public.productos'::regclass and i.indnatts = 1 and a.attname = 'subcategoria_id'
  ),
  'productos.subcategoria_id is indexed'
);

-- Seed (S3)
select is((select count(*)::int from public.subcategorias), 63, 'there are 63 subcategories');
select results_eq(
  $$select categoria_id, count(*)::int from public.subcategorias group by categoria_id order by categoria_id$$,
  $$values ('deportes', 6), ('electronica', 10), ('herramientas', 6), ('hogar', 9), ('juguetes', 6),
           ('libros', 5), ('mascotas', 5), ('otros', 4), ('ropa', 7), ('vehiculos', 5)$$,
  'each category has the approved number of subcategories'
);
select is(
  (select count(*)::int from public.categorias c
    join public.subcategorias s on s.id = c.id || '-otros' and s.categoria_id = c.id and s.nombre = 'Otros'),
  10, 'each of the 10 categories has an "<cat>-otros" child named Otros'
);
select is(
  (select count(*)::int from public.subcategorias s
    where s.id like '%-otros' and s.orden = (select max(orden) from public.subcategorias x where x.categoria_id = s.categoria_id)
      and s.orden = (select count(*) from public.subcategorias x where x.categoria_id = s.categoria_id)),
  10, '"Otros" is last in every category and orden runs 1..n'
);
select is(
  (select count(*)::int from public.subcategorias where id not like categoria_id || '-%'),
  0, 'every id is <categoria_id>-<slug>'
);
select results_eq(
  $$select categoria_id, nombre, orden::int from public.subcategorias where id = 'electronica-celulares'$$,
  $$values ('electronica', 'Celulares', 1)$$,
  'Celulares is the first subcategory of Electrónica'
);

select ok(
  exists (
    select 1 from public.productos
    where vendedor_id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeee0001'
  ),
  'demo products exist to exercise migration backfill'
);

-- Backfill: the demo seed products moved to their category's "Otros".
select is(
  (select count(*)::int from public.productos
    where vendedor_id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeee0001' and subcategoria_id <> categoria_id || '-otros'),
  0, 'existing products were backfilled to <categoria>-otros'
);

-- Public read. Use a signed-in identity without a completed app profile.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000014a2', 'lector-14@test.local');
set local role anon;
select is((select count(*)::int from public.subcategorias), 63, 'anon can read every subcategory');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014a2","role":"authenticated"}', true);
select is((select count(*)::int from public.subcategorias), 63, 'authenticated can read every subcategory');
select throws_ok(
  $$insert into public.subcategorias (id, categoria_id, nombre) values ('otros-x', 'otros', 'X')$$,
  '42501', null, 'authenticated cannot write subcategories'
);
reset role;

-- Product integrity
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000014a1', 'vendedor-14@test.local');
insert into public.usuarios (id, telefono, nombre_completo, es_vendedor) values
  ('00000000-0000-0000-0000-0000000014a1', '70001401', 'Vendedor Catorce', false);

select throws_ok(
  $$insert into public.productos (id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base) values
    ('00000000-0000-0000-0000-000000001401', '00000000-0000-0000-0000-0000000014a1', 'hogar', 'electronica-celulares', 'Producto cruzado', 'buen_estado', 'borrador', 100)$$,
  '23503', null, 'a subcategory from another category is rejected'
);
select throws_ok(
  $$insert into public.productos (id, vendedor_id, categoria_id, titulo, condicion, estado, precio_base) values
    ('00000000-0000-0000-0000-000000001402', '00000000-0000-0000-0000-0000000014a1', 'hogar', 'Producto sin sub', 'buen_estado', 'borrador', 100)$$,
  '23502', null, 'a product without subcategory is rejected'
);
select lives_ok(
  $$insert into public.productos (id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base) values
    ('00000000-0000-0000-0000-000000001403', '00000000-0000-0000-0000-0000000014a1', 'electronica', 'electronica-celulares', 'iPhone 15 Pro', 'buen_estado', 'borrador', 100)$$,
  'a matching category/subcategory pair is accepted'
);
select is(
  (select count(*)::int from public.productos where id in ('00000000-0000-0000-0000-000000001401', '00000000-0000-0000-0000-000000001402')),
  0, 'rejected inserts leave no rows'
);

select * from finish();
rollback;
