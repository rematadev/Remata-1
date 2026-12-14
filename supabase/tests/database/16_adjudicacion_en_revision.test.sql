begin;
select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000cc01', 'vendedor-remata@test.local'),
  ('00000000-0000-0000-0000-00000000cc02', 'ganador-remata@test.local'),
  ('00000000-0000-0000-0000-00000000cc03', 'segundo-remata@test.local');
insert into public.usuarios (id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-00000000cc01', '71000051', 'Vendedor Revisión'),
  ('00000000-0000-0000-0000-00000000cc02', '71000052', 'Ganador Revisión'),
  ('00000000-0000-0000-0000-00000000cc03', '71000053', 'Segundo Revisión');
insert into public.productos (id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base) values
  ('00000000-0000-0000-0000-00000000cc04', '00000000-0000-0000-0000-00000000cc01', 'otros', 'otros-otros', 'Producto en revisión', 'buen_estado', 'en_subasta', 100),
  ('00000000-0000-0000-0000-00000000cc05', '00000000-0000-0000-0000-00000000cc01', 'otros', 'otros-otros', 'Producto con ganador baneado', 'buen_estado', 'en_subasta', 100);
insert into public.subastas (id, producto_id, vendedor_id, estado, precio_actual, total_pujas, ganador_id, inicia_en, finaliza_en) values
  ('00000000-0000-0000-0000-00000000cc06', '00000000-0000-0000-0000-00000000cc04', '00000000-0000-0000-0000-00000000cc01', 'activa', 180, 2, '00000000-0000-0000-0000-00000000cc02', now() - interval '1 hour', now() - interval '1 minute'),
  ('00000000-0000-0000-0000-00000000cc07', '00000000-0000-0000-0000-00000000cc05', '00000000-0000-0000-0000-00000000cc01', 'activa', 200, 2, '00000000-0000-0000-0000-00000000cc02', now() - interval '1 hour', now() - interval '1 minute');
insert into public.pujas (subasta_id, comprador_id, monto) values
  ('00000000-0000-0000-0000-00000000cc06', '00000000-0000-0000-0000-00000000cc03', 150),
  ('00000000-0000-0000-0000-00000000cc06', '00000000-0000-0000-0000-00000000cc02', 180),
  ('00000000-0000-0000-0000-00000000cc07', '00000000-0000-0000-0000-00000000cc03', 150),
  ('00000000-0000-0000-0000-00000000cc07', '00000000-0000-0000-0000-00000000cc02', 200);

insert into moderacion.cuentas (usuario_id, estado) values ('00000000-0000-0000-0000-00000000cc02', 'en_revision');
set local role anon;
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-00000000cc06'), 0, 'review does not close the expired auction');
reset role;
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-00000000cc06'), 0, 'review creates no order');
select results_eq(
  $$select ganador_id, precio_actual, total_pujas from public.subastas where id = '00000000-0000-0000-0000-00000000cc06'$$,
  $$values ('00000000-0000-0000-0000-00000000cc02'::uuid, 180::numeric(12,2), 2)$$,
  'review retains the original winner, price and bid count'
);
select is((select count(*)::int from public.pujas where subasta_id = '00000000-0000-0000-0000-00000000cc06'), 2, 'review retains the original bid history');

-- Model an already-held auction while the bidder's transaction still sees time left.
update public.subastas set finaliza_en = now() + interval '1 minute'
where id = '00000000-0000-0000-0000-00000000cc06';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000cc03","role":"authenticated"}', true);
select is(public.procesar_puja('00000000-0000-0000-0000-00000000cc06',
  '00000000-0000-0000-0000-00000000cc03', 220),
  '{"ok":false,"error":"Esta subasta no está activa."}'::jsonb, 'an unresolved hold rejects new bids regardless of the transaction clock');
reset role;
select is((select count(*)::int from public.pujas where subasta_id = '00000000-0000-0000-0000-00000000cc06'),
  2, 'a rejected bid leaves the bid history intact');
select results_eq(
  $$select ganador_id, precio_actual, total_pujas, finaliza_en from public.subastas where id = '00000000-0000-0000-0000-00000000cc06'$$,
  $$values ('00000000-0000-0000-0000-00000000cc02'::uuid, 180::numeric(12,2), 2, now() + interval '1 minute')$$,
  'a rejected bid changes neither the price and winner nor the deadline'
);
update public.subastas set finaliza_en = now() - interval '1 minute'
where id = '00000000-0000-0000-0000-00000000cc06';

-- Removing the restriction models a cleared review; this test is about the auction closer.
delete from moderacion.cuentas where usuario_id = '00000000-0000-0000-0000-00000000cc02';
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-00000000cc06'), 1, 'the cleared winner settles on the next close');
select results_eq(
  $$select comprador_id, monto from public.ordenes where subasta_id = '00000000-0000-0000-0000-00000000cc06'$$,
  $$values ('00000000-0000-0000-0000-00000000cc02'::uuid, 180::numeric(12,2))$$,
  'the cleared winner keeps the binding price'
);

-- An ordinary auction that is not held can still receive bids before expiry.
savepoint ordinary_bid;
update public.subastas set finaliza_en = now() + interval '1 hour'
where id = '00000000-0000-0000-0000-00000000cc07';
set local role authenticated;
select is(public.procesar_puja('00000000-0000-0000-0000-00000000cc07',
  '00000000-0000-0000-0000-00000000cc03', 250)->>'ok', 'true', 'non-held active auctions still accept valid bids');
reset role;
-- pgTAP accounts for TAP calls in a temporary sequence; rollback does not reset the count.
rollback to savepoint ordinary_bid;
release savepoint ordinary_bid;

insert into moderacion.cuentas (usuario_id, estado) values ('00000000-0000-0000-0000-00000000cc02', 'en_revision');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-00000000cc07'), 0, 'hold persists until the buyer review is resolved');
update moderacion.cuentas set estado = 'baneada'
where usuario_id = '00000000-0000-0000-0000-00000000cc02';
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-00000000cc07'), 1, 'a confirmed ban resolves the expired auction without an award');
select is((select estado::text from public.subastas where id = '00000000-0000-0000-0000-00000000cc07'), 'cancelada', 'the auction is archived as cancelled');
select is((select count(*)::int from public.ordenes where subasta_id = '00000000-0000-0000-0000-00000000cc07'), 0, 'the second bidder is not awarded an order');
select is((select count(*)::int from public.pujas where subasta_id = '00000000-0000-0000-0000-00000000cc07'), 2, 'the archived auction retains both bids');

select * from finish();
rollback;
