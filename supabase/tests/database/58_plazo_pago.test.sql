-- 24 horas para pagar una subasta ganada: plazo, cancelación, volver a publicar y reputación.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
-- Orden k: producto 8500+k, subasta 8700+k, orden 8300+k.
create function pg_temp.o(k int) returns uuid language sql as $$ select pg_temp.uid(8300 + k) $$;
create function pg_temp.s(k int) returns uuid language sql as $$ select pg_temp.uid(8700 + k) $$;
create function pg_temp.cod(x jsonb) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'estado', x->>'ok') $$;

create function pg_temp.ganada(k int, vendedor int default 9001) returns void language plpgsql as $$
begin
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base,fotos)
  values (pg_temp.uid(8500+k), pg_temp.uid(vendedor), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50,
    '["https://ejemplo.test/a.jpg"]');
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en,ganador_id,total_pujas)
  values (pg_temp.s(k), pg_temp.uid(8500+k), pg_temp.uid(vendedor), 'finalizada', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 day',
    pg_temp.uid(9002), 1);
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
  values (pg_temp.o(k), pg_temp.s(k), pg_temp.uid(8500+k), pg_temp.uid(vendedor), pg_temp.uid(9002), 100, 7, 'pendiente_coordinacion');
end $$;
create function pg_temp.vencer(k int) returns void language sql
as $$ update public.ordenes set vence_pago_en = clock_timestamp() - interval '1 microsecond' where id = pg_temp.o(k) $$;
create function pg_temp.qr(k int) returns jsonb language plpgsql as $$
begin
  perform pg_temp.como(9002);
  return public.crear_pago_orden(pg_temp.o(k));
end $$;
create function pg_temp.vencer_qr(k int) returns void language sql
as $$ update public.pagos set vence_en = clock_timestamp() - interval '1 microsecond' where orden_id = pg_temp.o(k) and estado = 'pendiente' $$;
create function pg_temp.simular(p_pago uuid) returns text language plpgsql as $$
begin
  perform pg_temp.como(9002);
  return pg_temp.cod(public.simular_pago(p_pago));
end $$;
-- estado:motivo:pagos
create function pg_temp.est(k int) returns text language sql as $$
  select o.estado || ':' || coalesce(o.motivo_cancelacion, '-') || ':'
    || coalesce((select string_agg(estado::text, ',' order by estado) from public.pagos where orden_id = o.id), '-')
    from public.ordenes o where o.id = pg_temp.o(k) $$;
create function pg_temp.republicar(k int, n int default 9001) returns text language plpgsql as $$
declare x jsonb;
begin
  perform pg_temp.como(n);
  x := public.republicar_devuelto(pg_temp.o(k));
  return coalesce(x->>'codigo', x->>'producto_id');
end $$;
create function pg_temp.reputacion(n int) returns text language sql
as $$ select (public.obtener_reputacion(pg_temp.uid(n))->>'totalVentas') || ':' || (public.obtener_reputacion(pg_temp.uid(n))->>'totalCompras') $$;

-- 9001 y 9004 venden, 9002 compra, 9003 tercero, 9006 administra
insert into auth.users(id, phone, phone_confirmed_at)
select pg_temp.uid(n), '5917000' || n, now() from unnest(array[9001,9002,9003,9004,9006]) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7222' || n, 'Nombre Apellido' from unnest(array[9001,9002,9003,9004,9006]) n;
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(9006));
update public.ordenes set vence_pago_en = null;

-- ── Columnas y permisos ─────────────────────────────────────────────────────
select col_type_is('public', 'ordenes', c, t, c) from (values ('vence_pago_en', 'timestamp with time zone'),
  ('cancelada_en', 'timestamp with time zone'), ('motivo_cancelacion', 'text'), ('republicado_id', 'uuid')) v(c, t);
select fk_ok('public', 'ordenes', 'republicado_id', 'public', 'productos', 'id');
select ok(not has_function_privilege(r, f, 'execute'), r || ' no ejecuta ' || f)
  from unnest(array['anon','authenticated','service_role']) r,
       unnest(array['moderacion.cancelar_impagas()', 'moderacion.fijar_plazo_pago()']) f;
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), f)
  from unnest(array['public.crear_pago_orden(uuid)', 'public.republicar_devuelto(uuid)']) f;
select ok(has_function_privilege(r, 'public.obtener_reputacion(uuid)', 'execute'), r || ' lee la reputación')
  from unnest(array['anon','authenticated']) r;
select is((select schedule || ' ' || command from cron.job where jobname = 'cancelar-impagas'),
  '* * * * * select moderacion.cancelar_impagas()', 'tarea cada minuto');

-- ── Pagos apagados ──────────────────────────────────────────────────────────
update moderacion.pagos_config set proveedor = null;
select pg_temp.ganada(1);
select is((select vence_pago_en from public.ordenes where id = pg_temp.o(1)), null, 'sin pagos no hay plazo');
update moderacion.pagos_config set proveedor = 'simulado';
select is(moderacion.cancelar_impagas(), 0, 'no hay nada vencido');
select is((select vence_pago_en from public.ordenes where id = pg_temp.o(1)), null, 'no lo recibe al activarlos');

select pg_temp.ganada(2);
select ok((select vence_pago_en - clock_timestamp() between interval '23 hours 59 minutes' and interval '24 hours'
  from public.ordenes where id = pg_temp.o(2)), '24 horas');
select pg_temp.vencer(2);
update moderacion.pagos_config set proveedor = null;
select is(moderacion.cancelar_impagas(), 0, 'apagados no cancela');
select is(pg_temp.est(2), 'pendiente_coordinacion:-:-', 'sigue igual');
select is((select vence_pago_en from public.ordenes where id = pg_temp.o(2)), null, 'se borra el plazo');
update moderacion.pagos_config set proveedor = 'simulado';
select is(moderacion.cancelar_impagas(), 0, 'y no vuelve');

-- El cierre real de la subasta también fija el plazo.
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
values (pg_temp.uid(8590), pg_temp.uid(9001), 'otros','otros-otros','Cierre','Descripción.','buen_estado','en_subasta',50);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en,ganador_id,total_pujas)
values (pg_temp.uid(8790), pg_temp.uid(8590), pg_temp.uid(9001), 'activa', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 minute',
  pg_temp.uid(9002), 1);
select public.finalizar_subastas_vencidas(pg_temp.uid(8790));
select isnt((select vence_pago_en from public.ordenes where subasta_id = pg_temp.uid(8790)), null, 'el cierre fija el plazo');

-- Un live no tiene plazo.
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
values (pg_temp.uid(8591), pg_temp.uid(9001), 'otros','otros-otros','Del live','Descripción.','buen_estado','borrador',50);
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values (pg_temp.uid(8592),pg_temp.uid(9001),'Live','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en) values (pg_temp.uid(8593),pg_temp.uid(8592),pg_temp.uid(8591),200,1,now());
select pg_temp.como(9002);
select is(pg_temp.simular((public.crear_pago_reserva((public.reservar_producto_live(pg_temp.uid(8593), 200)->>'reserva_id')::uuid)->>'pago_id')::uuid),
  'pagado', 'venta en live');
select is((select array_agg(vence_pago_en) from public.ordenes where producto_id = pg_temp.uid(8591)),
  array[null]::timestamptz[], 'el live no tiene plazo');

-- ── Cancelación ─────────────────────────────────────────────────────────────
select pg_temp.ganada(3);
select pg_temp.ganada(4);
update public.ordenes set estado = 'coordinando' where id = pg_temp.o(4);
select pg_temp.ganada(5);
select pg_temp.qr(5);
select pg_temp.vencer_qr(5);
update public.ordenes set estado = 'pago_pendiente' where id = pg_temp.o(5);
select is(moderacion.cancelar_impagas(), 0, 'antes del plazo no cancela');
select pg_temp.vencer(k) from unnest(array[3,4,5]) k;
select is(moderacion.cancelar_impagas(), 3, 'cancela las tres en los tres estados');
select is(pg_temp.est(3), 'cancelada:sin_pago:-', 'sin QR');
select is(pg_temp.est(4), 'cancelada:sin_pago:-', 'coordinando');
select is(pg_temp.est(5), 'cancelada:sin_pago:vencido', 'el QR vencido queda cerrado');
select isnt((select cancelada_en from public.ordenes where id = pg_temp.o(3)), null, 'con fecha');
select is(moderacion.cancelar_impagas(), 0, 'una sola vez');
select is(pg_temp.qr(3)->>'codigo', 'PLAZO_VENCIDO', 'cancelada no da QR');
select is((select estado::text from public.subastas where id = pg_temp.s(3)), 'finalizada', 'la subasta no cambia');
select throws_ok($$update public.ordenes set motivo_cancelacion = 'otro' where id = pg_temp.o(1)$$, '23514', null, 'motivo acotado');

-- QR vigente al vencer el plazo.
select pg_temp.ganada(6);
create temp table qr6 as select pg_temp.qr(6) x;
select pg_temp.vencer(6);
select is(moderacion.cancelar_impagas(), 0, 'con un QR vigente espera');
select is(pg_temp.qr(6)->>'pago_id', (select x->>'pago_id' from qr6), 'se sigue viendo el mismo QR');
select pg_temp.vencer_qr(6);
select is(pg_temp.qr(6)->>'codigo', 'PLAZO_VENCIDO', 'no sale otro');
select is(pg_temp.qr(6)->>'error', 'El plazo para pagar ya venció.', 'mensaje');
select is((select count(*)::int from public.pagos where orden_id = pg_temp.o(6)), 1, 'un solo pago');
select is(moderacion.cancelar_impagas(), 1, 'vencido el QR, cancela');

-- Vencido sin que corra la tarea.
select pg_temp.ganada(7);
select pg_temp.vencer(7);
select is(pg_temp.qr(7)->>'codigo', 'PLAZO_VENCIDO', 'no espera a la tarea');
select is(pg_temp.est(7), 'pendiente_coordinacion:-:-', 'sin tocar la orden');

-- ── Pagos tardíos ───────────────────────────────────────────────────────────
select pg_temp.ganada(8);
create temp table qr8 as select (pg_temp.qr(8)->>'pago_id')::uuid id;
select pg_temp.vencer_qr(8), pg_temp.vencer(8);
select is(pg_temp.simular((select id from qr8)), 'pagado', 'antes de cancelar vale como venta');
select is(moderacion.cancelar_impagas(), 1, 'cancela la 7, no la pagada');
select is(pg_temp.est(8), 'pago_confirmado:-:pagado', 'sigue vendida');

select is(pg_temp.simular((select id from public.pagos where orden_id = pg_temp.o(5))), 'a_devolver', 'tarde: se devuelve');
select is(pg_temp.est(5), 'cancelada:sin_pago:a_devolver', 'no la revive');
select is((select monto from public.pagos where orden_id = pg_temp.o(5)), 100::numeric(12,2), 'completo');
select is((select count(*)::int from public.cobros where orden_id = pg_temp.o(5)), 0, 'sin cobro');
select pg_temp.como(9006);
select is((select jsonb_agg(jsonb_build_array(c->>'tipo', c->>'origen', c->>'titulo'))
  from jsonb_array_elements(public.casos_remata()->'casos') c where c->>'titulo' in ('Producto 3', 'Producto 4', 'Producto 5')),
  '[["devolucion", "pago_tardio", "Producto 5"]]'::jsonb, 'el único caso es el pago tardío');

-- Una compra pagada no se cancela aunque el estado no lo diga.
select pg_temp.ganada(9);
select pg_temp.qr(9);
update public.pagos set estado = 'pagado' where orden_id = pg_temp.o(9);
select pg_temp.vencer(9);
select is(moderacion.cancelar_impagas(), 0, 'compra pagada');
select is(pg_temp.est(9), 'pendiente_coordinacion:-:pagado', 'intacta');

-- Si una falla, las demás se cancelan.
select pg_temp.ganada(10);
select pg_temp.ganada(11);
select pg_temp.vencer(10), pg_temp.vencer(11);
create function pg_temp.fallar() returns trigger language plpgsql as $$ begin raise exception 'falla'; end $$;
create trigger fallar before update on public.ordenes for each row when (old.id = '00000000-0000-0000-0000-000000008310')
execute function pg_temp.fallar();
set local client_min_messages = error;
select is(moderacion.cancelar_impagas(), 1, 'cada orden aparte');
set local client_min_messages = notice;
drop trigger fallar on public.ordenes;
select is(pg_temp.est(10) || ' ' || pg_temp.est(11), 'pendiente_coordinacion:-:- cancelada:sin_pago:-', 'solo la sana');

-- ── Sin avisos, entrega ni contacto ─────────────────────────────────────────
select ok(not moderacion.entrega_habilitada(pg_temp.o(3)), 'entrega no habilitada');
select pg_temp.como(9002);
select is(public.entregas_disponibles(pg_temp.o(3))->>'habilitada', 'false', 'sin fechas');
select is(pg_temp.cod(public.elegir_entrega(pg_temp.o(3), 'coordinar')), 'ORDEN_CERRADA', 'no se elige entrega');
select is(pg_temp.cod(public.contacto_orden(pg_temp.o(3))), 'NO_DISPONIBLE', 'sin contacto del comprador');
select pg_temp.como(9001);
select is(pg_temp.cod(public.contacto_orden(pg_temp.o(3))), 'NO_DISPONIBLE', 'ni del vendedor');
select is(pg_temp.cod(public.marcar_entregado(pg_temp.o(3))), 'SIN_PAGO_QR', 'no se entrega');
select moderacion.recordar_entregas(clock_timestamp());
select is((select count(*)::int from moderacion.avisos_telefono where orden_id in (select pg_temp.o(k) from generate_series(3,6) k)),
  0, 'sin avisos');

-- ── Volver a publicar ───────────────────────────────────────────────────────
select is(pg_temp.republicar(3, 9003), 'ORDEN_NO_ENCONTRADA', 'otra persona no');
select is(pg_temp.republicar(3, 9002), 'ORDEN_NO_ENCONTRADA', 'quien compraba tampoco');
select is(pg_temp.republicar(3, null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.republicar(1), 'ORDEN_NO_ENCONTRADA', 'una venta sin cancelar ni cobro, como antes');
select is(pg_temp.republicar(9), 'ORDEN_NO_ENCONTRADA', 'tampoco sin cobro');
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(9001), 'en_revision');
select is(pg_temp.republicar(3), 'CUENTA_RESTRINGIDA', 'cuenta suspendida');
delete from moderacion.cuentas where usuario_id = pg_temp.uid(9001);
insert into moderacion.pausas(subasta_id, producto_id) values (pg_temp.s(4), pg_temp.uid(8504));
select is(pg_temp.republicar(4), 'PRODUCTO_NO_DISPONIBLE', 'lo retirado no vuelve');
create temp table nuevo as select pg_temp.republicar(3)::uuid id;
select is((select array[p.titulo, p.estado::text, p.precio_base::text, p.fotos::text, p.vendedor_id::text]
  from public.productos p join nuevo n on n.id = p.id),
  array['Producto 3', 'borrador', '50.00', '["https://ejemplo.test/a.jpg"]', pg_temp.uid(9001)::text], 'copia en borrador');
select is(pg_temp.republicar(3), (select id::text from nuevo), 'dos veces da la misma');
select is((select republicado_id from public.ordenes where id = pg_temp.o(3)), (select id from nuevo), 'queda anotada');
select is((select count(*)::int from public.productos where titulo = 'Producto 3'), 2, 'una sola copia');
delete from public.productos where id = (select id from nuevo);
select is((select republicado_id from public.ordenes where id = pg_temp.o(3)), null, 'borrar la copia la suelta');

-- El cobro devuelto sigue igual.
select pg_temp.ganada(12);
select pg_temp.simular((pg_temp.qr(12)->>'pago_id')::uuid);
select is(pg_temp.republicar(12), 'VENTA_NO_DEVUELTA', 'retenido no');
update public.cobros set estado = 'devuelto' where orden_id = pg_temp.o(12);
update public.ordenes set estado = 'cancelada' where id = pg_temp.o(12);
create temp table devuelto as select pg_temp.republicar(12) id;
select is(pg_temp.republicar(12), (select id from devuelto), 'idempotente');
select is((select republicado_id::text from public.cobros where orden_id = pg_temp.o(12)), (select id from devuelto), 'en el cobro');

-- ── Reputación y calificaciones ─────────────────────────────────────────────
select pg_temp.ganada(13, 9004);
select pg_temp.ganada(14, 9004);
-- La orden que falló antes no tiene que sumarse a esta cancelación.
update public.ordenes set vence_pago_en = null where id = pg_temp.o(10);
select is(pg_temp.reputacion(9004), '2:0', 'antes cuenta las dos');
create temp table compras as select (public.obtener_reputacion(pg_temp.uid(9002))->>'totalCompras')::int n;
select pg_temp.vencer(14);
select moderacion.cancelar_impagas();
select is(pg_temp.reputacion(9004), '1:0', 'la cancelada no es venta');
select is((public.obtener_reputacion(pg_temp.uid(9002))->>'totalCompras')::int, (select n - 1 from compras), 'ni compra');

create function pg_temp.calificar(autor int, destino int, orden text) returns text language sql as $$
  select format('insert into public.calificaciones(orden_id, autor_id, destinatario_id, puntaje) values (%L, %L, %L, 5)',
    orden, pg_temp.uid(autor), pg_temp.uid(destino)) $$;
select pg_temp.como(9002);
set local role authenticated;
select throws_ok(pg_temp.calificar(9002, 9004, pg_temp.s(14)::text), '42501', null, 'quien no pagó no califica');
select throws_ok(pg_temp.calificar(9002, 9004, upper(pg_temp.s(14)::text)), '42501', null, 'tampoco en mayúsculas');
select throws_ok(pg_temp.calificar(9002, 9004, '{' || replace(pg_temp.s(14)::text, '-', '') || '}'), '42501', null, 'ni con otra forma');
select lives_ok(pg_temp.calificar(9002, 9004, pg_temp.s(13)::text), 'la otra sí');
select is(public.obtener_reputacion(pg_temp.uid(9004))->'calificacionesRecientes'->0->>'producto_titulo', 'Producto 13',
  'la reseña trae el producto');
select pg_temp.como(9004);
select throws_ok(pg_temp.calificar(9004, 9002, pg_temp.s(14)::text), '42501', null, 'quien vendía tampoco');
select pg_temp.como(9003);
select throws_ok(pg_temp.calificar(9003, 9004, pg_temp.s(14)::text), '42501', null, 'ni un tercero');

-- Las partes leen el plazo; nadie escribe desde la API.
select pg_temp.como(9002);
select is((select motivo_cancelacion from public.ordenes where id = pg_temp.o(14)), 'sin_pago', 'quien compraba lee el motivo');
select is_empty($$update public.ordenes set vence_pago_en = now() + interval '1 year', motivo_cancelacion = null,
  cancelada_en = null, republicado_id = null returning 1$$, 'quien compra no escribe');
select pg_temp.como(9001);
select isnt_empty($$select vence_pago_en, cancelada_en, republicado_id from public.ordenes where id = pg_temp.o(3)$$, 'quien vende lee');
select is_empty($$update public.ordenes set motivo_cancelacion = null returning 1$$, 'quien vende no escribe');
select pg_temp.como(9003);
select is_empty($$select 1 from public.ordenes where id = pg_temp.o(3)$$, 'un tercero no lee');
reset role;

select * from finish();
rollback;
