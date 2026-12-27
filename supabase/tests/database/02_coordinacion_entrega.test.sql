-- La tabla de coordinación (quién la lee y la escribe), el retiro de la vía de propuestas y de la
-- entrega con foto, y las coordinaciones que quedaron de antes. Elegir y cambiar: ver 52.
begin;
select plan(39);

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.o(k int) returns uuid language sql as $$ select pg_temp.uid(1300 + k) $$;
create function pg_temp.cod(x jsonb) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'estado', x->>'ok') $$;
-- Hora en punto de Bolivia, h horas después de la actual.
create function pg_temp.slot(h int) returns timestamptz language sql
as $$ select (date_trunc('hour', now() at time zone 'America/La_Paz') + make_interval(hours => h)) at time zone 'America/La_Paz' $$;

create function pg_temp.crear_orden(k int, estado public.estado_orden default 'pendiente_coordinacion')
returns void language sql security definer as $$
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(1100+k), pg_temp.uid(1201), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
  values (pg_temp.uid(1400+k), pg_temp.uid(1100+k), pg_temp.uid(1201), 'finalizada', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 day');
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
  values (pg_temp.o(k), pg_temp.uid(1400+k), pg_temp.uid(1100+k), pg_temp.uid(1201), pg_temp.uid(1202), 100, 7, estado);
$$;
create function pg_temp.pagar(k int) returns text language plpgsql as $$
begin
  perform pg_temp.como(1202);
  return public.simular_pago((public.crear_pago_orden(pg_temp.o(k))->>'pago_id')::uuid)->>'estado';
end $$;
-- Coordinación tal como la dejaba la vía anterior: sin paga_envio y con una o dos confirmaciones.
create function pg_temp.vieja(orden uuid, horario timestamptz, comprador boolean default true, vendedor boolean default false,
  modalidad public.modalidad_entrega default 'delivery') returns void language sql security definer as $$
  insert into public.coordinacion_entrega(orden_id, modalidad, direccion, horario, propuesto_por,
    confirmado_comprador_en, confirmado_vendedor_en)
  values (orden, modalidad, case when modalidad = 'delivery' then 'Vieja 1' end, horario,
    pg_temp.uid(case when comprador then 1202 else 1201 end),
    case when comprador then now() end, case when vendedor then now() end);
$$;
create function pg_temp.coord(orden uuid) returns text language sql security definer as $$
  select concat_ws('|', modalidad, coalesce(direccion, '-'), revision, coalesce(paga_envio, '-'),
    confirmado_comprador_en is not null, confirmado_vendedor_en is not null)
    from public.coordinacion_entrega where orden_id = orden $$;
create function pg_temp.fila(k int) returns text language sql security definer as $$
  select to_jsonb(c)::text from public.coordinacion_entrega c where orden_id = pg_temp.o(k) $$;
create function pg_temp.estado(orden uuid) returns text language sql security definer
as $$ select estado::text from public.ordenes where id = orden $$;
create function pg_temp.elegir(orden uuid, h int) returns text language plpgsql as $$
begin
  perform pg_temp.como(1202);
  return pg_temp.cod(public.elegir_horario(orden, 'delivery', 'Calle 1', pg_temp.slot(h)));
end $$;
create function pg_temp.marcar(orden uuid) returns text language plpgsql as $$
begin
  perform pg_temp.como(1201);
  return pg_temp.cod(public.marcar_entregado(orden));
end $$;

-- 1201 vende, 1202 compra, 1203 tercero
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(1201,1203) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7120' || n, 'Nombre Apellido' from generate_series(1201,1203) n;
insert into public.envios_config(vendedor_id, direccion_retiro, paga, retiro_en_persona)
values (pg_temp.uid(1201), 'Calle Retiro 1', 'comprador', true);
insert into public.envios_franjas(vendedor_id, dia, desde, hasta)
select pg_temp.uid(1201), d, 0, 24 from generate_series(1,7) d;
update moderacion.pagos_config set proveedor = 'simulado';

-- ── Esquema ─────────────────────────────────────────────────────────────────
select has_table('public', 'coordinacion_entrega', 'coordinacion_entrega table exists');
select enum_has_labels('public', 'modalidad_entrega', array['delivery', 'pickup'], 'modalidad_entrega has delivery and pickup');
select col_is_unique('public', 'coordinacion_entrega', 'orden_id', 'one coordination per order');
select pg_temp.crear_orden(1);
select throws_ok(
  $$insert into public.coordinacion_entrega (orden_id, modalidad, direccion, horario, propuesto_por)
    values (pg_temp.o(1), 'delivery', '   ', now() + interval '1 day', pg_temp.uid(1202))$$,
  '23514', null, 'delivery requires a non-blank direccion');

-- ── La vía anterior ya no existe ────────────────────────────────────────────
select hasnt_function('public', 'proponer_entrega');
select hasnt_function('public', 'confirmar_entrega');
select hasnt_function('public', 'registrar_entrega');
select hasnt_function('moderacion', 'proponer_entrega');
select hasnt_function('moderacion', 'confirmar_entrega');
set local role authenticated;
select pg_temp.como(1202);
select throws_ok(f, '42883', null, 'con sesión no existe: ' || f) from unnest(array[
  $$select public.proponer_entrega(null::uuid, null::public.modalidad_entrega, null::text, null::timestamptz)$$,
  'select public.confirmar_entrega(null::uuid, 1)', 'select public.registrar_entrega(null::uuid, null::text)']) f;

-- ── Sin escritura directa y solo las dos partes leen ────────────────────────
reset role;
select pg_temp.crear_orden(2);
set local role authenticated;
select is(pg_temp.elegir(pg_temp.o(2), 5), 'pago_pendiente', 'elige');
select set_config('test.fila', pg_temp.fila(2), true);
select pg_temp.como(1202);
select is((select count(*)::int from public.coordinacion_entrega where orden_id = pg_temp.o(2)), 1, 'the buyer can read the coordination');
select pg_temp.como(1201);
select is((select count(*)::int from public.coordinacion_entrega where orden_id = pg_temp.o(2)), 1, 'the seller can read the coordination');
select throws_ok(
  $$insert into public.coordinacion_entrega (orden_id, modalidad, horario, propuesto_por)
    values (pg_temp.o(1), 'pickup', now() + interval '1 day', pg_temp.uid(1201))$$,
  '42501', null, 'clients cannot insert coordination rows directly');
with changed as (
  update public.coordinacion_entrega set confirmado_vendedor_en = null where orden_id = pg_temp.o(2) returning *
)
select is(count(*)::int, 0, 'the seller cannot change the row') from changed;
with changed as (
  delete from public.coordinacion_entrega where orden_id = pg_temp.o(2) returning *
)
select is(count(*)::int, 0, 'the seller cannot delete the coordination') from changed;
select pg_temp.como(1203);
select is((select count(*)::int from public.coordinacion_entrega), 0, 'a third party cannot read the coordination');
select is(pg_temp.cod(public.elegir_horario(pg_temp.uid(9999), 'pickup', null, pg_temp.slot(5))),
  'ORDEN_NO_ENCONTRADA', 'unknown order is rejected');
select is(pg_temp.fila(2), current_setting('test.fila'), 'nada cambió');
reset role;
select pg_temp.crear_orden(3, 'pago_confirmado');
set local role authenticated;
select is(pg_temp.elegir(pg_temp.o(3), 5), 'ORDEN_NO_COORDINABLE', 'an order past coordination cannot be scheduled');
select is(pg_temp.coord(pg_temp.o(3)), null, 'no row for the non-coordinable order');
select is(pg_temp.estado(pg_temp.o(3)), 'pago_confirmado', 'non-coordinable order keeps its estado');

-- ── Propuesta vieja a medio confirmar: subasta ──────────────────────────────
reset role;
select pg_temp.crear_orden(4, 'coordinando');
select pg_temp.crear_orden(5, 'coordinando');
select pg_temp.vieja(pg_temp.o(4), now() + interval '1 day');
-- Contrapropuesta del vendedor, con el horario ya pasado.
select pg_temp.vieja(pg_temp.o(5), now() - interval '1 day', false, true, 'pickup');
set local role authenticated;
select pg_temp.como(1201);
select is(pg_temp.cod(public.cambiar_horario(pg_temp.o(4), pg_temp.slot(6))), 'SIN_HORARIO', 'a medias no es un horario acordado');
select is(pg_temp.marcar(pg_temp.o(4)), 'SIN_PAGO_QR', 'ni se entrega');
select is(pg_temp.elegir(pg_temp.o(4), 5), 'pago_pendiente', 'la elige quien compra');
select is(pg_temp.coord(pg_temp.o(4)), 'delivery|Calle 1|2|comprador|t|t', 'reemplazada, con las dos confirmaciones');
select is(pg_temp.estado(pg_temp.o(4)), 'pago_pendiente', 'falta pagar');
select is(pg_temp.elegir(pg_temp.o(5), 5), 'pago_pendiente', 'también la que propuso el vendedor y venció');
select is(pg_temp.coord(pg_temp.o(5)), 'delivery|Calle 1|2|comprador|t|t', 'reemplazada');

-- ── Propuesta vieja a medio confirmar: live ya pagado ───────────────────────
reset role;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
values (pg_temp.uid(1190), pg_temp.uid(1201), 'otros','otros-otros','Del live','Descripción.','buen_estado','borrador',50);
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values (pg_temp.uid(1191),pg_temp.uid(1201),'Live','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en)
values (pg_temp.uid(1192),pg_temp.uid(1191),pg_temp.uid(1190),200,1,now());
set local role authenticated;
select pg_temp.como(1202);
select public.simular_pago((public.crear_pago_reserva((public.reservar_producto_live(pg_temp.uid(1192), 200)->>'reserva_id')::uuid)->>'pago_id')::uuid);
reset role;
select set_config('test.live', (select id::text from public.ordenes where producto_id = pg_temp.uid(1190)), true);
update public.ordenes set estado = 'coordinando' where id = current_setting('test.live')::uuid;
select pg_temp.vieja(current_setting('test.live')::uuid, now() + interval '1 day');
set local role authenticated;
select is(pg_temp.elegir(current_setting('test.live')::uuid, 5), 'pago_confirmado', 'live: queda pagada, sin otro cobro');
select is(pg_temp.coord(current_setting('test.live')::uuid), 'delivery|Calle 1|2|comprador|t|t', 'reemplazada');

-- ── Coordinaciones viejas confirmadas por los dos ───────────────────────────
reset role;
select pg_temp.crear_orden(k, 'pago_pendiente') from generate_series(6,7) k;
set local role authenticated;
select is(pg_temp.pagar(k), 'pagado', 'paga ' || k) from generate_series(6,7) k;
reset role;
select pg_temp.vieja(pg_temp.o(6), now() + interval '1 day', true, true);
select pg_temp.vieja(pg_temp.o(7), now() - interval '1 hour', true, true, 'pickup');
set local role authenticated;
select is(pg_temp.marcar(pg_temp.o(k)), 'entregado', 'se marca sin envío ni foto ' || k) from generate_series(6,7) k;
select is(pg_temp.estado(pg_temp.o(6)), 'entregado', 'orden entregada');
select is(pg_temp.coord(pg_temp.o(6)), 'delivery|Vieja 1|1|-|t|t', 'conserva lo acordado');

select * from finish();
rollback;
