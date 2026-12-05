-- Tests for procesar_puja: bids by authenticated buyers must update the auction,
-- and nobody can bid on behalf of another user.
begin;
select plan(16);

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

insert into public.productos (id, tienda_id, vendedor_id, categoria_id, titulo, condicion, estado, precio_base) values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'Producto de prueba', 'buen_estado', 'en_subasta', 100);

-- Ends in 1 minute: a valid bid must extend it by 2 minutes.
insert into public.subastas (id, producto_id, vendedor_id, estado, precio_actual, incremento_minimo, total_pujas, inicia_en, finaliza_en) values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000a1', 'activa', 100, 5, 0, now() - interval '1 day', now() + interval '1 minute');

-- Anonymous callers cannot bid.
set local role anon;
select throws_ok(
  $$select public.procesar_puja('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000b1', 110)$$,
  '42501', null, 'anon cannot execute procesar_puja'
);
reset role;

-- Buyer b1 bids for themselves.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is(
  (public.procesar_puja('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000b1', 110) ->> 'ok'),
  'true', 'buyer bid is accepted'
);
reset role;

select is((select precio_actual from public.subastas where id = '00000000-0000-0000-0000-000000000201'), 110.00::numeric(12,2), 'buyer bid updates precio_actual');
select is((select ganador_id from public.subastas where id = '00000000-0000-0000-0000-000000000201'), '00000000-0000-0000-0000-0000000000b1'::uuid, 'buyer bid sets ganador_id');
select is((select total_pujas from public.subastas where id = '00000000-0000-0000-0000-000000000201'), 1, 'buyer bid increments total_pujas');
select ok((select finaliza_en > now() + interval '90 seconds' from public.subastas where id = '00000000-0000-0000-0000-000000000201'), 'bid in the last minutes extends the timer to 2 minutes');
select is((select count(*)::int from public.pujas where subasta_id = '00000000-0000-0000-0000-000000000201'), 1, 'one bid stored');

-- Buyer b1 tries to bid as b2: rejected, nothing changes.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is(
  public.procesar_puja('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000b2', 200),
  '{"ok": false, "error": "No podés pujar en nombre de otro usuario."}'::jsonb,
  'bidding on behalf of another user is rejected'
);
reset role;
select is((select precio_actual from public.subastas where id = '00000000-0000-0000-0000-000000000201'), 110.00::numeric(12,2), 'impersonation leaves precio_actual unchanged');
select is((select ganador_id from public.subastas where id = '00000000-0000-0000-0000-000000000201'), '00000000-0000-0000-0000-0000000000b1'::uuid, 'impersonation leaves ganador_id unchanged');
select is((select count(*)::int from public.pujas where subasta_id = '00000000-0000-0000-0000-000000000201'), 1, 'impersonation stores no bid');

-- Seller cannot bid on their own auction (existing rule).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is(
  public.procesar_puja('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000a1', 300),
  '{"ok": false, "error": "No podés pujar en tu propia subasta."}'::jsonb,
  'seller cannot bid on own auction'
);

-- Minimum increment (existing rule).
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select is(
  (public.procesar_puja('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000b2', 112) ->> 'ok'),
  'false', 'bid under precio_actual + incremento_minimo is rejected'
);

-- Second buyer outbids.
select is(
  (public.procesar_puja('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000b2', 120) ->> 'ok'),
  'true', 'second buyer bid is accepted'
);
reset role;
select is((select ganador_id from public.subastas where id = '00000000-0000-0000-0000-000000000201'), '00000000-0000-0000-0000-0000000000b2'::uuid, 'outbid moves ganador_id');

-- Buyers still cannot update auctions directly.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
update public.subastas set precio_actual = 1 where id = '00000000-0000-0000-0000-000000000201';
reset role;
select is((select precio_actual from public.subastas where id = '00000000-0000-0000-0000-000000000201'), 120.00::numeric(12,2), 'buyer cannot update the auction directly');

select * from finish();
rollback;
