-- Tests for auction closing and order creation (finalizar_subastas_vencidas).
begin;
select plan(46);

-- Isolate from demo seed data (rolled back at the end).
update public.subastas set estado = 'cancelada' where estado = 'activa';

-- Fixtures: one seller, two buyers, four products/auctions.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'vendedor@test.local'),
  ('00000000-0000-0000-0000-0000000000b1', 'comprador@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'otro@test.local');

insert into public.usuarios (id, telefono, nombre_completo, es_vendedor) values
  ('00000000-0000-0000-0000-0000000000a1', '70000001', 'Vendedor Test', true),
  ('00000000-0000-0000-0000-0000000000b1', '70000002', 'Comprador Test', false),
  ('00000000-0000-0000-0000-0000000000b2', '70000003', 'Otro Test', false);

insert into public.tiendas (id, usuario_id, slug) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'tienda-test');

insert into public.productos (id, tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base) values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto con ganador', 'buen_estado', 'en_subasta', 100),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto sin pujas', 'buen_estado', 'en_subasta', 100),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto bajo reserva', 'buen_estado', 'en_subasta', 100),
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto todavia activo', 'buen_estado', 'en_subasta', 100);

insert into public.subastas (id, producto_id, vendedor_id, estado, precio_actual, precio_reserva, total_pujas, ganador_id, inicia_en, finaliza_en) values
  -- Expired with a winner, no reserve: order expected.
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000a1', 'activa', 250, null, 3, '00000000-0000-0000-0000-0000000000b1', now() - interval '2 days', now() - interval '1 minute'),
  -- Expired with no bids: no order, product back to borrador.
  ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000a1', 'activa', 100, null, 0, null, now() - interval '2 days', now() - interval '1 minute'),
  -- Expired with bids under the reserve: no order, winner cleared, product back to borrador.
  ('00000000-0000-0000-0000-000000000203', '00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000a1', 'activa', 150, 500, 2, '00000000-0000-0000-0000-0000000000b2', now() - interval '2 days', now() - interval '1 minute'),
  -- Still running: untouched.
  ('00000000-0000-0000-0000-000000000204', '00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-0000000000a1', 'activa', 120, null, 1, '00000000-0000-0000-0000-0000000000b2', now() - interval '1 day', now() + interval '1 hour');

-- Schema
select has_table('public', 'ordenes', 'ordenes table exists');
select has_function('public', 'finalizar_subastas_vencidas', array['uuid'], 'finalizar_subastas_vencidas(uuid) exists');

-- First run closes the three expired auctions.
select is(public.finalizar_subastas_vencidas(), 3, 'first run closes the 3 expired auctions');

-- Winner auction
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-000000000201'), 'finalizada', 'auction with winner is finalizada');
select isnt((select finalizada_real_en from public.subastas where id = '00000000-0000-0000-0000-000000000201'), null, 'finalizada_real_en is set');
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000201'), 1, 'one order created for the winner auction');
select results_eq(
  $$select comprador_id, vendedor_id, producto_id, monto, comision, moneda, estado::text from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000201'$$,
  $$values ('00000000-0000-0000-0000-0000000000b1'::uuid, '00000000-0000-0000-0000-0000000000a1'::uuid, '00000000-0000-0000-0000-000000000101'::uuid, 250.00::numeric(12,2), 17.50::numeric(12,2), 'BOB'::text, 'pendiente_coordinacion'::text)$$,
  'order copies the binding price, parties, 7% commission and starts at pendiente_coordinacion'
);
select is((select estado::text from public.productos where id = '00000000-0000-0000-0000-000000000101'), 'reservado', 'sold product becomes reservado');

-- No bids
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-000000000202'), 'finalizada', 'auction without bids is finalizada');
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000202'), 0, 'no order without bids');
select is((select estado::text from public.productos where id = '00000000-0000-0000-0000-000000000102'), 'borrador', 'product without bids returns to borrador');

-- Reserve not met
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-000000000203'), 'finalizada', 'auction under reserve is finalizada');
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000203'), 0, 'no order when reserve is not met');
select is((select ganador_id from public.subastas where id = '00000000-0000-0000-0000-000000000203'), null, 'winner cleared when reserve is not met');
select is((select estado::text from public.productos where id = '00000000-0000-0000-0000-000000000103'), 'borrador', 'product under reserve returns to borrador');

-- Running auction untouched
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-000000000204'), 'activa', 'running auction stays activa');

-- Idempotency: second run changes nothing.
select is(public.finalizar_subastas_vencidas(), 0, 'second run closes nothing');
select is((select count(*)::int from public.ordenes where vendedor_id = '00000000-0000-0000-0000-0000000000a1'), 1, 'second run creates no duplicate order');

-- Single-auction variant only touches the given auction.
update public.subastas set finaliza_en = now() - interval '1 second' where id = '00000000-0000-0000-0000-000000000204';
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000000202'), 0, 'targeting an already closed auction closes nothing');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000000204'), 1, 'targeting an expired auction closes it');
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-000000000204'), 'finalizada', 'targeted auction is finalizada');
select results_eq(
  $$select comprador_id, monto, comision from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000204'$$,
  $$values ('00000000-0000-0000-0000-0000000000b2'::uuid, 120.00::numeric(12,2), 8.40::numeric(12,2))$$,
  'targeted auction creates the order for its winner at the binding price'
);
select is((select estado::text from public.productos where id = '00000000-0000-0000-0000-000000000104'), 'reservado', 'targeted auction product becomes reservado');

-- Hardening fixtures: a poison row, a healthy row, an auction that already has
-- an order, and a price exactly at the reserve, all expired in the same run.
insert into public.productos (id, tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base) values
  ('00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto envenenado', 'buen_estado', 'en_subasta', 100),
  ('00000000-0000-0000-0000-000000000106', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto sano', 'buen_estado', 'en_subasta', 100),
  ('00000000-0000-0000-0000-000000000107', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto con orden previa', 'buen_estado', 'en_subasta', 100),
  ('00000000-0000-0000-0000-000000000108', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto en la reserva', 'buen_estado', 'en_subasta', 100);

insert into public.subastas (id, producto_id, vendedor_id, estado, precio_actual, precio_reserva, total_pujas, ganador_id, inicia_en, finaliza_en) values
  -- Winner equals seller: the order insert violates ordenes_partes_chk.
  ('00000000-0000-0000-0000-000000000205', '00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-0000000000a1', 'activa', 300, null, 1, '00000000-0000-0000-0000-0000000000a1', now() - interval '2 days', now() - interval '3 minutes'),
  ('00000000-0000-0000-0000-000000000206', '00000000-0000-0000-0000-000000000106', '00000000-0000-0000-0000-0000000000a1', 'activa', 300, null, 1, '00000000-0000-0000-0000-0000000000b1', now() - interval '2 days', now() - interval '2 minutes'),
  ('00000000-0000-0000-0000-000000000207', '00000000-0000-0000-0000-000000000107', '00000000-0000-0000-0000-0000000000a1', 'activa', 400, null, 2, '00000000-0000-0000-0000-0000000000b2', now() - interval '2 days', now() - interval '2 minutes'),
  ('00000000-0000-0000-0000-000000000208', '00000000-0000-0000-0000-000000000108', '00000000-0000-0000-0000-0000000000a1', 'activa', 500, 500, 4, '00000000-0000-0000-0000-0000000000b1', now() - interval '2 days', now() - interval '2 minutes');

insert into public.ordenes (subasta_id, producto_id, vendedor_id, comprador_id, monto, comision) values
  ('00000000-0000-0000-0000-000000000207', '00000000-0000-0000-0000-000000000107', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', 99, 5);

select is(public.finalizar_subastas_vencidas(), 3, 'a failing auction is skipped and the other 3 still close');

-- Poison row stays untouched.
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-000000000205'), 'activa', 'auction whose order cannot be created stays activa');
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000205'), 0, 'no order for the failing auction');
select is((select estado::text from public.productos where id = '00000000-0000-0000-0000-000000000105'), 'en_subasta', 'failing auction product is unchanged');

-- Healthy row in the same run still closes.
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-000000000206'), 'finalizada', 'healthy auction in the same run is finalizada');
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000206'), 1, 'healthy auction in the same run gets its order');
select is((select estado::text from public.productos where id = '00000000-0000-0000-0000-000000000106'), 'reservado', 'healthy auction product becomes reservado');

-- Existing order: the auction closes, the order is neither duplicated nor overwritten.
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-000000000207'), 'finalizada', 'auction with an existing order is finalizada');
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000207'), 1, 'existing order is not duplicated');
select is((select monto from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000207'), 99.00::numeric(12,2), 'existing order is not overwritten');

-- Price exactly at the reserve sells.
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-000000000208'), 'finalizada', 'auction at the reserve is finalizada');
select results_eq(
  $$select comprador_id, monto, comision from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000208'$$,
  $$values ('00000000-0000-0000-0000-0000000000b1'::uuid, 500.00::numeric(12,2), 35.00::numeric(12,2))$$,
  'price equal to the reserve creates the order'
);

-- The failing auction keeps being skipped and is never counted.
select is(public.finalizar_subastas_vencidas(), 0, 'the failing auction is not counted on later runs');

-- RLS: only the buyer and the seller can read the order.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000201'), 0, 'a third party cannot read the order');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000201'), 1, 'the buyer can read the order');
select throws_ok(
  $$insert into public.ordenes (subasta_id, producto_id, vendedor_id, comprador_id, monto, comision) values ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 1, 0)$$,
  '42501', null, 'clients cannot create orders directly'
);
reset role;

select is(public.calcular_comision(50), 5.00::numeric(12,2), 'commission has a Bs 5 minimum');
select is((select count(*)::int from cron.job where jobname = 'finalizar-subastas-vencidas' and schedule = '* * * * *'), 1, 'pg_cron runs the closing every minute');

-- Seller can read but not change or delete the order.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000201'), 1, 'the seller can read the order');
with changed as (
  update public.ordenes set monto = 1 where subasta_id = '00000000-0000-0000-0000-000000000201' returning *
)
select is(count(*)::int, 0, 'the seller cannot update the order') from changed;
with changed as (
  delete from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000201' returning *
)
select is(count(*)::int, 0, 'the seller cannot delete the order') from changed;
reset role;

-- Anonymous visitors can trigger the closing fallback but cannot read orders.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(public.finalizar_subastas_vencidas('ffffffff-ffff-ffff-ffff-ffffffffffff'), 0, 'anonymous call with an unknown auction is a no-op');
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-000000000201'), 0, 'anonymous visitors cannot read orders');
reset role;

select * from finish();
rollback;
