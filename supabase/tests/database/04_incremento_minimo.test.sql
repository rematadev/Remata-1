-- S10: el incremento mínimo de una subasta es obligatorio, al menos Bs 10 y múltiplo de 10.
begin;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000004a1', 'vendedor-incremento@test.local');

insert into public.usuarios (id, telefono, nombre_completo, es_vendedor) values
  ('00000000-0000-0000-0000-0000000004a1', '70000401', 'Vendedor Incremento', true);

insert into public.tiendas (id, usuario_id, slug) values
  ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004a1', 'tienda-incremento');

-- subastas.producto_id es único: un producto por subasta, con el mismo id que la subasta.
insert into public.productos (id, tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
select ('00000000-0000-0000-0000-000000000' || sufijo)::uuid, '00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004a1', 'otros', 'otros-otros', 'Producto incremento ' || sufijo, 'buen_estado', 'en_subasta', 100
from unnest(array['415', '405', '410', '450', '499']) as sufijo;

create function pg_temp.insertar_subasta(p_id uuid, p_incremento numeric)
returns void language sql as $$
  insert into public.subastas (id, producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en)
  values (p_id, p_id, '00000000-0000-0000-0000-0000000004a1', 'activa', 100, p_incremento, now(), now() + interval '1 day')
$$;

select throws_ok(
  $$select pg_temp.insertar_subasta('00000000-0000-0000-0000-000000000415', 15)$$,
  '23514', null, 'incremento 15 (no múltiplo de 10) es rechazado'
);
select throws_ok(
  $$select pg_temp.insertar_subasta('00000000-0000-0000-0000-000000000405', 5)$$,
  '23514', null, 'incremento 5 (menor a Bs 10) es rechazado'
);
select is(
  (select count(*)::int from public.subastas where vendedor_id = '00000000-0000-0000-0000-0000000004a1'),
  0, 'los incrementos rechazados no guardan subastas'
);
select lives_ok(
  $$select pg_temp.insertar_subasta('00000000-0000-0000-0000-000000000410', 10)$$,
  'incremento 10 es aceptado'
);
select lives_ok(
  $$select pg_temp.insertar_subasta('00000000-0000-0000-0000-000000000450', 50)$$,
  'incremento 50 es aceptado'
);

insert into public.subastas (id, producto_id, vendedor_id, estado, precio_actual, inicia_en, finaliza_en)
values ('00000000-0000-0000-0000-000000000499', '00000000-0000-0000-0000-000000000499', '00000000-0000-0000-0000-0000000004a1', 'activa', 100, now(), now() + interval '1 day');
select is(
  (select incremento_minimo from public.subastas where id = '00000000-0000-0000-0000-000000000499'),
  10.00::numeric(12,2), 'el incremento por defecto es Bs 10'
);

select throws_ok(
  $$update public.subastas set incremento_minimo = 25 where id = '00000000-0000-0000-0000-000000000410'$$,
  '23514', null, 'cambiar el incremento a 25 es rechazado'
);
select is(
  (select incremento_minimo from public.subastas where id = '00000000-0000-0000-0000-000000000410'),
  10.00::numeric(12,2), 'el update rechazado deja el incremento en 10'
);

select * from finish();
rollback;
