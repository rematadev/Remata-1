-- Tests for delivery coordination (coordinacion_entrega, proponer_entrega,
-- confirmar_entrega): only the two parties coordinate, the buyer proposes
-- first and owns modalidad/dirección, every new proposal resets the other
-- party's confirmation, and the order moves to pago_pendiente only after both
-- confirmed (CLAUDE.md rules 2 and 3).
begin;
select plan(84);

-- Fixtures: seller a1, buyer b1, third party b2; four orders.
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
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto 1', 'buen_estado', 'reservado', 100),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto 2', 'buen_estado', 'reservado', 100),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto 3', 'buen_estado', 'reservado', 100),
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'otros', 'otros-otros', 'Producto 4', 'buen_estado', 'reservado', 100);

insert into public.subastas (id, producto_id, vendedor_id, estado, precio_actual, total_pujas, ganador_id, inicia_en, finaliza_en, finalizada_real_en) values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000a1', 'finalizada', 200, 1, '00000000-0000-0000-0000-0000000000b1', now() - interval '2 days', now() - interval '1 hour', now() - interval '1 hour'),
  ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000a1', 'finalizada', 200, 1, '00000000-0000-0000-0000-0000000000b1', now() - interval '2 days', now() - interval '1 hour', now() - interval '1 hour'),
  ('00000000-0000-0000-0000-000000000203', '00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000a1', 'finalizada', 200, 1, '00000000-0000-0000-0000-0000000000b1', now() - interval '2 days', now() - interval '1 hour', now() - interval '1 hour'),
  ('00000000-0000-0000-0000-000000000204', '00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-0000000000a1', 'finalizada', 200, 1, '00000000-0000-0000-0000-0000000000b1', now() - interval '2 days', now() - interval '1 hour', now() - interval '1 hour');

insert into public.ordenes (id, subasta_id, producto_id, vendedor_id, comprador_id, monto, comision, estado) values
  -- O1: main delivery flow.
  ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 200, 14, 'pendiente_coordinacion'),
  -- O2: already paid, cannot be coordinated.
  ('00000000-0000-0000-0000-000000000302', '00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 200, 14, 'pago_confirmado'),
  -- O3: pickup, counter-proposals by both parties.
  ('00000000-0000-0000-0000-000000000303', '00000000-0000-0000-0000-000000000203', '00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 200, 14, 'pendiente_coordinacion'),
  -- O4: proposal whose horario has passed.
  ('00000000-0000-0000-0000-000000000304', '00000000-0000-0000-0000-000000000204', '00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 200, 14, 'pendiente_coordinacion');

-- ── Schema ───────────────────────────────────────────────────────────────────
select has_table('public', 'coordinacion_entrega', 'coordinacion_entrega table exists');
select enum_has_labels('public', 'modalidad_entrega', array['delivery', 'pickup'], 'modalidad_entrega has delivery and pickup');
select has_function('public', 'proponer_entrega', array['uuid', 'modalidad_entrega', 'text', 'timestamp with time zone'], 'proponer_entrega exists');
select has_function('public', 'confirmar_entrega', array['uuid', 'integer'], 'confirmar_entrega exists');
select col_is_unique('public', 'coordinacion_entrega', 'orden_id', 'one coordination per order');
select is(
  (select prosecdef from pg_proc where oid = 'public.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz)'::regprocedure),
  true, 'proponer_entrega is SECURITY DEFINER'
);
select is(
  (select prosecdef from pg_proc where oid = 'public.confirmar_entrega(uuid, integer)'::regprocedure),
  true, 'confirmar_entrega is SECURITY DEFINER'
);
select throws_ok(
  $$insert into public.coordinacion_entrega (orden_id, modalidad, direccion, horario, propuesto_por) values ('00000000-0000-0000-0000-000000000302', 'delivery', '   ', now() + interval '1 day', '00000000-0000-0000-0000-0000000000b1')$$,
  '23514', null, 'delivery requires a non-blank direccion'
);

-- ── Anonymous callers ────────────────────────────────────────────────────────
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  $$select public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'delivery', 'Calle 1', now() + interval '1 day')$$,
  '42501', null, 'anon cannot execute proponer_entrega'
);
select throws_ok(
  $$select public.confirmar_entrega('00000000-0000-0000-0000-000000000301', 1)$$,
  '42501', null, 'anon cannot execute confirmar_entrega'
);
reset role;

-- ── O1: rejected first proposals change nothing ─────────────────────────────
set local role authenticated;

-- Seller cannot make the first proposal.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'pickup', null, now() + interval '1 day'),
  '{"ok": false, "error": "El comprador tiene que hacer la primera propuesta de entrega."}'::jsonb,
  'the seller cannot make the first proposal'
);
select is((select count(*)::int from public.coordinacion_entrega), 0, 'rejected seller proposal creates no row');

-- Third party.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'delivery', 'Calle 1', now() + interval '1 day'),
  '{"ok": false, "error": "Orden no encontrada."}'::jsonb,
  'a third party cannot propose'
);
select is(
  public.proponer_entrega('ffffffff-ffff-ffff-ffff-ffffffffffff', 'delivery', 'Calle 1', now() + interval '1 day'),
  '{"ok": false, "error": "Orden no encontrada."}'::jsonb,
  'unknown order is rejected'
);

-- Buyer with invalid input.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'delivery', 'Calle 1', now() - interval '1 minute'),
  '{"ok": false, "error": "El horario tiene que ser en el futuro."}'::jsonb,
  'a past horario is rejected'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'delivery', 'Calle 1', now()),
  '{"ok": false, "error": "El horario tiene que ser en el futuro."}'::jsonb,
  'horario equal to now is rejected'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'delivery', 'Calle 1', null),
  '{"ok": false, "error": "El horario tiene que ser en el futuro."}'::jsonb,
  'a missing horario is rejected'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'delivery', '   ', now() + interval '1 day'),
  '{"ok": false, "error": "Ingresá la dirección de entrega."}'::jsonb,
  'delivery with a blank direccion is rejected'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'delivery', null, now() + interval '1 day'),
  '{"ok": false, "error": "Ingresá la dirección de entrega."}'::jsonb,
  'delivery without direccion is rejected'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', null, 'Calle 1', now() + interval '1 day'),
  '{"ok": false, "error": "Elegí delivery o pickup."}'::jsonb,
  'the buyer must choose a modalidad'
);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000301', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301')),
  '{"ok": false, "error": "Todavía no hay una propuesta de entrega."}'::jsonb,
  'cannot confirm without a proposal'
);
select is((select count(*)::int from public.coordinacion_entrega), 0, 'rejected buyer calls create no row');
select is(
  (select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000301'),
  'pendiente_coordinacion', 'rejected calls leave the order in pendiente_coordinacion'
);

-- ── O1: buyer proposes delivery ─────────────────────────────────────────────
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'delivery', '  Av. Banzer 123  ', now() + interval '1 day'),
  '{"ok": true}'::jsonb,
  'the buyer proposes delivery'
);
select results_eq(
  $$select modalidad::text, direccion, horario, propuesto_por, confirmado_comprador_en, confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301'$$,
  $$values ('delivery'::text, 'Av. Banzer 123'::text, now() + interval '1 day', '00000000-0000-0000-0000-0000000000b1'::uuid, now(), null::timestamptz)$$,
  'proposal stored with trimmed direccion and the buyer marked as confirmed'
);
select is(
  (select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000301'),
  'coordinando', 'first proposal moves the order to coordinando'
);

-- The seller cannot choose modalidad or dirección: rejected, nothing changes.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select set_config(
  'test.coordinacion_md5',
  (select md5(to_jsonb(c)::text) from public.coordinacion_entrega c where orden_id = '00000000-0000-0000-0000-000000000301'),
  true
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'pickup', 'Otra calle 9', now() + interval '2 days'),
  '{"ok": false, "error": "Solo el comprador puede elegir la modalidad y la dirección."}'::jsonb,
  'the seller cannot send modalidad and direccion'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'pickup', null, now() + interval '2 days'),
  '{"ok": false, "error": "Solo el comprador puede elegir la modalidad y la dirección."}'::jsonb,
  'the seller cannot send only a modalidad'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', null, 'Otra calle 9', now() + interval '2 days'),
  '{"ok": false, "error": "Solo el comprador puede elegir la modalidad y la dirección."}'::jsonb,
  'the seller cannot send only a direccion'
);
select is(
  (select md5(to_jsonb(c)::text) from public.coordinacion_entrega c where orden_id = '00000000-0000-0000-0000-000000000301'),
  current_setting('test.coordinacion_md5'),
  'rejected seller modalidad/direccion calls leave the coordination byte-identical'
);
select is(
  (select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000301'),
  'coordinando', 'rejected seller modalidad/direccion calls leave the order coordinando'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

-- The proposer cannot confirm their own proposal.
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000301', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301')),
  '{"ok": false, "error": "Ya confirmaste esta propuesta. Falta la otra parte."}'::jsonb,
  'the proposer cannot confirm their own proposal'
);
select is(
  (select confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301'),
  null, 'self-confirmation does not confirm the seller'
);

-- Third party cannot confirm or read.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000301', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301')),
  '{"ok": false, "error": "Orden no encontrada."}'::jsonb,
  'a third party cannot confirm'
);
select is((select count(*)::int from public.coordinacion_entrega), 0, 'a third party cannot read the coordination');

-- Buyer and seller can read.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301'), 1, 'the buyer can read the coordination');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301'), 1, 'the seller can read the coordination');

-- No direct writes, even by a party.
select throws_ok(
  $$insert into public.coordinacion_entrega (orden_id, modalidad, horario, propuesto_por) values ('00000000-0000-0000-0000-000000000303', 'pickup', now() + interval '1 day', '00000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'clients cannot insert coordination rows directly'
);
with changed as (
  update public.coordinacion_entrega set confirmado_vendedor_en = now() where orden_id = '00000000-0000-0000-0000-000000000301' returning *
)
select is(count(*)::int, 0, 'the seller cannot confirm by updating the row') from changed;
with changed as (
  delete from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301' returning *
)
select is(count(*)::int, 0, 'the seller cannot delete the coordination') from changed;

-- ── O1: seller counter-proposal keeps modalidad and direccion ───────────────
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'delivery', 'Calle 1', now() - interval '1 hour'),
  '{"ok": false, "error": "El horario tiene que ser en el futuro."}'::jsonb,
  'seller counter-proposal with a past horario is rejected'
);
select results_eq(
  $$select modalidad::text, direccion, horario, propuesto_por, confirmado_comprador_en, confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301'$$,
  $$values ('delivery'::text, 'Av. Banzer 123'::text, now() + interval '1 day', '00000000-0000-0000-0000-0000000000b1'::uuid, now(), null::timestamptz)$$,
  'rejected counter-proposal leaves the coordination unchanged'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', null, null, now() + interval '2 days'),
  '{"ok": true}'::jsonb,
  'the seller counter-proposes a new horario'
);
select results_eq(
  $$select modalidad::text, direccion, horario, propuesto_por, confirmado_comprador_en, confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301'$$,
  $$values ('delivery'::text, 'Av. Banzer 123'::text, now() + interval '2 days', '00000000-0000-0000-0000-0000000000a1'::uuid, null::timestamptz, now())$$,
  'seller counter-proposal keeps modalidad/direccion, clears the buyer and confirms the seller'
);
select is(
  (select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000301'),
  'coordinando', 'order stays coordinando after a counter-proposal'
);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000301', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301')),
  '{"ok": false, "error": "Ya confirmaste esta propuesta. Falta la otra parte."}'::jsonb,
  'the seller cannot confirm their own counter-proposal'
);

-- ── O1: buyer confirms → pago_pendiente ─────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000301', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301')),
  '{"ok": true, "confirmado": true}'::jsonb,
  'the buyer confirms the seller horario'
);
select results_eq(
  $$select confirmado_comprador_en, confirmado_vendedor_en, horario from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301'$$,
  $$values (now(), now(), now() + interval '2 days')$$,
  'both parties confirmed the same horario'
);
select is(
  (select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000301'),
  'pago_pendiente', 'both confirmations move the order to pago_pendiente'
);

-- Confirming twice and proposing after both confirmed are rejected.
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000301', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301')),
  '{"ok": false, "error": "El horario ya fue confirmado por ambas partes."}'::jsonb,
  'confirming twice is rejected'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', 'pickup', null, now() + interval '3 days'),
  '{"ok": false, "error": "El horario ya fue confirmado por ambas partes."}'::jsonb,
  'the buyer cannot re-propose after both confirmed'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000301', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301')),
  '{"ok": false, "error": "El horario ya fue confirmado por ambas partes."}'::jsonb,
  'the seller cannot confirm again after both confirmed'
);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000301', null, null, now() + interval '3 days'),
  '{"ok": false, "error": "El horario ya fue confirmado por ambas partes."}'::jsonb,
  'the seller cannot re-propose after both confirmed'
);
select results_eq(
  $$select modalidad::text, direccion, horario, propuesto_por, confirmado_comprador_en, confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000301'$$,
  $$values ('delivery'::text, 'Av. Banzer 123'::text, now() + interval '2 days', '00000000-0000-0000-0000-0000000000a1'::uuid, now(), now())$$,
  'calls after both confirmed leave the coordination unchanged'
);
select is(
  (select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000301'),
  'pago_pendiente', 'calls after both confirmed leave the order in pago_pendiente'
);

-- ── O2: order not in a coordinable state ────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000302', 'pickup', null, now() + interval '1 day'),
  '{"ok": false, "error": "Esta orden ya no se puede coordinar."}'::jsonb,
  'an order past coordination cannot get a proposal'
);
select is((select count(*)::int from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000302'), 0, 'no row for the non-coordinable order');
select is((select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000302'), 'pago_confirmado', 'non-coordinable order keeps its estado');

-- ── O3: pickup, counter-proposals by both, buyer switches to delivery ───────
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000303', 'pickup', 'ignorada', now() + interval '1 day'),
  '{"ok": true}'::jsonb,
  'the buyer proposes pickup'
);
select results_eq(
  $$select modalidad::text, direccion, propuesto_por, confirmado_comprador_en, confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000303'$$,
  $$values ('pickup'::text, null::text, '00000000-0000-0000-0000-0000000000b1'::uuid, now(), null::timestamptz)$$,
  'pickup stores no direccion'
);
select is((select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000303'), 1, 'first proposal has revision 1');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000303', null, null, now() + interval '3 hours'),
  '{"ok": true}'::jsonb,
  'the seller counter-proposes without modalidad'
);
select results_eq(
  $$select modalidad::text, direccion, horario, propuesto_por, confirmado_comprador_en, confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000303'$$,
  $$values ('pickup'::text, null::text, now() + interval '3 hours', '00000000-0000-0000-0000-0000000000a1'::uuid, null::timestamptz, now())$$,
  'seller counter-proposal on pickup keeps pickup'
);
select is((select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000303'), 2, 'counter-proposal increments revision');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000303', 'delivery', 'Calle Sucre 45', now() + interval '5 hours'),
  '{"ok": true}'::jsonb,
  'the buyer counter-proposes switching to delivery'
);
select results_eq(
  $$select modalidad::text, direccion, horario, propuesto_por, confirmado_comprador_en, confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000303'$$,
  $$values ('delivery'::text, 'Calle Sucre 45'::text, now() + interval '5 hours', '00000000-0000-0000-0000-0000000000b1'::uuid, now(), null::timestamptz)$$,
  'buyer counter-proposal changes modalidad/direccion, clears the seller and confirms the buyer'
);
select is((select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000303'), 3, 'every proposal increments revision');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

-- The seller still has an older proposal open: confirming it is rejected.
select set_config('test.coordinacion_md5', (select md5(to_jsonb(c)::text) from public.coordinacion_entrega c where orden_id = '00000000-0000-0000-0000-000000000303'), true);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000303', 1),
  '{"ok": false, "error": "La propuesta cambió. Revisá el nuevo horario antes de confirmar."}'::jsonb,
  'confirming a stale revision after a buyer re-proposal is rejected'
);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000303', null),
  '{"ok": false, "error": "La propuesta cambió. Revisá el nuevo horario antes de confirmar."}'::jsonb,
  'confirming without a revision is rejected'
);
select is(
  (select md5(to_jsonb(c)::text) from public.coordinacion_entrega c where orden_id = '00000000-0000-0000-0000-000000000303'),
  current_setting('test.coordinacion_md5'),
  'rejected stale confirmations leave the coordination byte-identical'
);
select is((select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000303'), 'coordinando', 'rejected stale confirmations leave the order coordinando');
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000303', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000303')),
  '{"ok": true, "confirmado": true}'::jsonb,
  'the seller confirms the buyer proposal'
);
select is((select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000303'), 'pago_pendiente', 'O3 moves to pago_pendiente');
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000303', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000303')),
  '{"ok": false, "error": "El horario ya fue confirmado por ambas partes."}'::jsonb,
  'the seller confirming twice is rejected'
);
select results_eq(
  $$select confirmado_comprador_en, confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000303'$$,
  $$values (now(), now())$$,
  'confirming twice changes nothing'
);

-- ── O4: confirming a proposal whose horario already passed ──────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000304', 'pickup', null, now() + interval '1 hour'),
  '{"ok": true}'::jsonb,
  'the buyer proposes on O4'
);
reset role;
update public.coordinacion_entrega set horario = now() - interval '1 minute' where orden_id = '00000000-0000-0000-0000-000000000304';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000304', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000304')),
  '{"ok": false, "error": "El horario propuesto ya pasó. Proponé uno nuevo."}'::jsonb,
  'a past horario cannot be confirmed'
);
select results_eq(
  $$select confirmado_comprador_en, confirmado_vendedor_en from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000304'$$,
  $$values (now(), null::timestamptz)$$,
  'rejected confirmation leaves the coordination unchanged'
);
select is((select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000304'), 'coordinando', 'rejected confirmation leaves the order coordinando');

-- The seller can recover by counter-proposing a future horario.
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000304', null, null, now() + interval '2 hours'),
  '{"ok": true}'::jsonb,
  'the seller re-proposes after the horario passed'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000304', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000304')),
  '{"ok": true, "confirmado": true}'::jsonb,
  'the buyer confirms the new horario'
);
select is((select estado::text from public.ordenes where id = '00000000-0000-0000-0000-000000000304'), 'pago_pendiente', 'O4 moves to pago_pendiente');
reset role;

-- Without a JWT subject (no auth.uid()) nothing can be done.
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select is(
  public.proponer_entrega('00000000-0000-0000-0000-000000000302', 'pickup', null, now() + interval '1 day'),
  '{"ok": false, "error": "Necesitás iniciar sesión."}'::jsonb,
  'proponer_entrega requires an authenticated user'
);
select is(
  public.confirmar_entrega('00000000-0000-0000-0000-000000000302', (select revision from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-000000000302')),
  '{"ok": false, "error": "Necesitás iniciar sesión."}'::jsonb,
  'confirmar_entrega requires an authenticated user'
);
reset role;

select * from finish();
rollback;
