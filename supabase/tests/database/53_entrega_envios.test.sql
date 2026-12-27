-- El envío: costo que carga quien vende, aprobación, "ya lo pedí", vencimiento, viaje fallido, horario liberado y pago tardío.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.o(k int) returns uuid language sql as $$ select pg_temp.uid(5300 + k) $$;
create function pg_temp.cod(x jsonb) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'estado', x->>'ok') $$;
create function pg_temp.slot(h int) returns timestamptz language sql
as $$ select (date_trunc('hour', now() at time zone 'America/La_Paz') + make_interval(hours => h)) at time zone 'America/La_Paz' $$;
-- Los límites usan fechas fijas y pasadas: no tocan lo agendado con el reloj real.
create function pg_temp.lp(t text) returns timestamptz language sql
as $$ select t::timestamp at time zone 'America/La_Paz' $$;

create function pg_temp.crear_orden(k int, vendedor int default 6201, comprador int default 6202) returns void
language sql security definer as $$
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(5500+k), pg_temp.uid(vendedor), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
  values (pg_temp.uid(5700+k), pg_temp.uid(5500+k), pg_temp.uid(vendedor), 'finalizada', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 day');
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
  values (pg_temp.o(k), pg_temp.uid(5700+k), pg_temp.uid(5500+k), pg_temp.uid(vendedor), pg_temp.uid(comprador), 100, 7, 'pendiente_coordinacion');
$$;
-- Horario acordado a mano, para fechas fijas.
create function pg_temp.agendar(k int, horario timestamptz, paga text default 'comprador',
  modalidad public.modalidad_entrega default 'delivery', estado public.estado_orden default 'pago_confirmado')
returns void language sql security definer as $$
  insert into public.coordinacion_entrega(orden_id, modalidad, direccion, horario, propuesto_por,
    confirmado_comprador_en, confirmado_vendedor_en, paga_envio)
  values (pg_temp.o(k), modalidad, case when modalidad = 'delivery' then 'Calle 1' end, horario, pg_temp.uid(6202), now(), now(), paga);
  update public.ordenes set estado = $5 where id = pg_temp.o(k);
$$;
create function pg_temp.nueva(k int, horario timestamptz, paga text default 'comprador') returns void language sql security definer
as $$ select pg_temp.crear_orden(k); select pg_temp.agendar(k, horario, paga); $$;

create function pg_temp.tick(t text) returns int language sql security definer
as $$ select moderacion.avanzar_envios(pg_temp.lp(t)) $$;
-- Orden: estado / horario vigente (si hay) / envíos estado:paga:falto en orden de creación.
create function pg_temp.est(k int) returns text language sql security definer as $$
  select o.estado::text || '/' || case when moderacion.horario_acordado(o.id) is null then '-' else 'h' end || '/' ||
    coalesce((select string_agg(e.estado::text || ':' || e.paga || ':' || coalesce(e.falto, '-'), ',' order by e.numero)
                from public.envios e where e.orden_id = o.id), '-')
    from public.ordenes o where o.id = pg_temp.o(k) $$;
create function pg_temp.pagos(k int) returns text language sql security definer as $$
  select coalesce((select string_agg(estado::text, ',' order by estado) from public.pagos where orden_id = pg_temp.o(k)), '-')
    || '/' || coalesce((select estado::text from public.cobros where orden_id = pg_temp.o(k)), '-') $$;
create function pg_temp.envio(k int) returns uuid language sql security definer
as $$ select id from public.envios where orden_id = pg_temp.o(k) order by numero desc limit 1 $$;
create function pg_temp.dato(k int) returns public.envios language sql security definer
as $$ select * from public.envios where id = pg_temp.envio(k) $$;
create function pg_temp.faltas(k int, parte text) returns int language sql security definer
as $$ select moderacion.faltas(pg_temp.o(k), parte) $$;
create function pg_temp.costo_en(k int, t text, costo numeric default 18, n int default 6201) returns text
language plpgsql security definer as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(moderacion.informar_costo_envio(pg_temp.envio(k), costo, pg_temp.lp(t)));
end $$;
create function pg_temp.aprobar_en(k int, t text, costo numeric default 18, n int default 6202) returns text
language plpgsql security definer as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(moderacion.aprobar_envio(pg_temp.envio(k), costo, pg_temp.lp(t)));
end $$;
create function pg_temp.pedido_en(k int, t text, n int default 6201) returns text language plpgsql security definer as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(moderacion.informar_envio_pedido(pg_temp.envio(k), pg_temp.lp(t)));
end $$;
create function pg_temp.costo(k int, costo numeric default 18, n int default 6201) returns text language plpgsql as $$
declare v_id uuid := pg_temp.envio(k);
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.informar_costo_envio(v_id, costo));
end $$;
create function pg_temp.aprobar(k int, costo numeric default 18, n int default 6202) returns text language plpgsql as $$
declare v_id uuid := pg_temp.envio(k);
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.aprobar_envio(v_id, costo));
end $$;
create function pg_temp.pedido(k int, n int default 6201) returns text language plpgsql as $$
declare v_id uuid := pg_temp.envio(k);
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.informar_envio_pedido(v_id));
end $$;
create function pg_temp.fallo(k int, falto text default 'comprador', n int default 6201) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.informar_envio_fallido(pg_temp.o(k), falto));
end $$;
create function pg_temp.elegir(k int, h int, modalidad public.modalidad_entrega default 'delivery') returns text language plpgsql as $$
begin
  perform pg_temp.como(6202);
  return pg_temp.cod(public.elegir_horario(pg_temp.o(k), modalidad, 'Calle 1', pg_temp.slot(h)));
end $$;
create function pg_temp.cambiar(k int, h int, n int default 6202) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.cambiar_horario(pg_temp.o(k), pg_temp.slot(h)));
end $$;
create function pg_temp.qr(k int) returns uuid language plpgsql as $$
begin
  perform pg_temp.como(6202);
  return (public.crear_pago_orden(pg_temp.o(k))->>'pago_id')::uuid;
end $$;
create function pg_temp.simular(p uuid) returns text language plpgsql as $$
begin
  perform pg_temp.como(6202);
  return pg_temp.cod(public.simular_pago(p));
end $$;
-- Mueve el horario de una entrega ya elegida, y el de su envío activo.
create function pg_temp.mover(k int, delta interval) returns void language sql security definer as $$
  update public.coordinacion_entrega set horario = clock_timestamp() + delta where orden_id = pg_temp.o(k);
  update public.envios set horario = (select horario from public.coordinacion_entrega where orden_id = pg_temp.o(k))
   where id = pg_temp.envio(k) and estado in ('por_cotizar','por_aprobar','aprobado','pedido');
$$;
create function pg_temp.tarea() returns int language sql security definer as $$ select public.avanzar_envios() $$;
-- Deja el envío pedido, con los tres pasos reales.
create function pg_temp.pedir(k int) returns text language plpgsql security definer as $$
begin
  perform pg_temp.mover(k, interval '10 minutes');
  perform pg_temp.tarea();
  if (pg_temp.dato(k)).paga = 'comprador' then
    perform pg_temp.costo(k);
    perform pg_temp.aprobar(k);
  end if;
  return pg_temp.pedido(k);
end $$;
create function pg_temp.suspender(n int, si boolean default true) returns void language plpgsql security definer as $$
begin
  if si then insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(n), 'en_revision');
  else delete from moderacion.cuentas where usuario_id = pg_temp.uid(n); end if;
end $$;
create function pg_temp.proveedor_pagos(p text) returns void language sql security definer
as $$ update moderacion.pagos_config set proveedor = p $$;

-- 6201 vende, 6202 compra, 6205 tercero
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(6201,6205) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7620' || n, 'Nombre Apellido' from generate_series(6201,6205) n;
insert into public.envios_config(vendedor_id, direccion_retiro, paga, retiro_en_persona)
values (pg_temp.uid(6201), 'Calle Retiro 1', 'comprador', true);
insert into public.envios_franjas(vendedor_id, dia, desde, hasta)
select pg_temp.uid(6201), d, 0, 24 from generate_series(1,7) d;

-- ── Estructura y permisos ───────────────────────────────────────────────────
-- Se vuelve a crear la fila: así no depende de cuándo se instaló la base.
delete from moderacion.envios_inicio;
insert into moderacion.envios_inicio default values;
select is((select desde from moderacion.envios_inicio), now() + interval '1 hour',
  'al instalar, solo cuentan los horarios con su última hora por delante');
select is((select count(*)::int from cron.job where jobname = 'avanzar-envios' and schedule = '* * * * *'), 1, 'cron cada minuto');
select ok((select relrowsecurity from pg_class where oid = 'public.envios'::regclass), 'con RLS');
select ok(not has_table_privilege('anon', 'public.envios', 'select')
  and not has_table_privilege('authenticated', 'public.envios', 'insert')
  and not has_table_privilege('authenticated', 'public.envios', 'update')
  and not has_table_privilege('authenticated', 'public.envios', 'delete'), 'sin escritura directa');
select columns_are('public', 'envios', array['id','numero','orden_id','horario','paga','estado','costo','moneda','falto',
  'costo_en','aprobado_en','pedido_en','cerrado_en','created_at','updated_at']);
select enum_has_labels('public', 'estado_envio', array['por_cotizar','por_aprobar','aprobado','pedido','entregado',
  'no_salio','fallido','cancelado']);
select ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'envios'), 'realtime');
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'), f)
  from unnest(array['public.informar_costo_envio(uuid,numeric)', 'public.aprobar_envio(uuid,numeric)',
    'public.informar_envio_pedido(uuid)', 'public.informar_envio_fallido(uuid,text)']) f;
select ok(not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
    and has_function_privilege('service_role', f, 'execute'), f || ' solo el servidor')
  from unnest(array['public.avanzar_envios()']) f;
select ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), f || ' interna')
  from unnest(array['moderacion.avanzar_envios(timestamptz)', 'moderacion.informar_costo_envio(uuid,numeric,timestamptz)',
    'moderacion.aprobar_envio(uuid,numeric,timestamptz)', 'moderacion.informar_envio_pedido(uuid,timestamptz)',
    'moderacion.liberar_horario(uuid)', 'moderacion.faltas(uuid,text)', 'moderacion.compra_pagada(uuid)']) f;
select pg_temp.proveedor_pagos('simulado');

-- ── Primer encendido y coordinaciones viejas ────────────────────────────────
update moderacion.envios_inicio set desde = pg_temp.lp('2025-01-05 12:00');
select pg_temp.nueva(1, pg_temp.lp('2025-01-05 11:59'));
select pg_temp.nueva(2, pg_temp.lp('2025-01-05 11:00'), 'vendedor');
select pg_temp.nueva(3, pg_temp.lp('2025-01-06 18:00'), null);
select is(pg_temp.tick('2025-01-05 11:30') + pg_temp.tick('2025-01-05 13:00') + pg_temp.tick('2025-01-06 17:30')
  + pg_temp.tick('2025-01-07 18:00'), 0, 'nada se crea ni se libera');
select is(pg_temp.est(1) || ' ' || pg_temp.est(2), 'pago_confirmado/h/- pago_confirmado/h/-', 'entregas anteriores intactas');
select is(pg_temp.est(3), 'pago_confirmado/h/-', 'sin paga_envio no se toca');
update moderacion.envios_inicio set desde = '-infinity';
delete from public.coordinacion_entrega where orden_id in (pg_temp.o(1), pg_temp.o(2));

-- ── Una hora antes se crea el envío ─────────────────────────────────────────
select pg_temp.nueva(4, pg_temp.lp('2025-01-13 18:00'));
select pg_temp.nueva(5, pg_temp.lp('2025-01-13 18:00'), 'vendedor');
select is(pg_temp.tick('2025-01-13 16:59:59'), 0, 'antes de la hora previa nada');
select is(pg_temp.tick('2025-01-13 17:00'), 2, 'a la hora previa justa');
select is(pg_temp.est(4), 'pago_confirmado/h/por_cotizar:comprador:-', 'paga el comprador: falta el costo');
select is(pg_temp.est(5), 'pago_confirmado/h/aprobado:vendedor:-', 'paga el vendedor: sin costo ni aprobación');
select is((pg_temp.dato(5)).costo, null, 'sin costo');
select is(pg_temp.tick('2025-01-13 17:00'), 0, 'idempotente');

-- ── Costo ───────────────────────────────────────────────────────────────────
select is(pg_temp.costo_en(5, '2025-01-13 17:05'), 'ENVIO_NO_COTIZABLE', 'envío gratis no lleva costo');
select is(pg_temp.aprobar_en(4, '2025-01-13 17:05'), 'ENVIO_NO_APROBABLE', 'sin costo no se aprueba');
select is(pg_temp.pedido_en(4, '2025-01-13 17:50'), 'ENVIO_NO_PEDIBLE', 'sin aprobar no se pide');
select is(pg_temp.costo_en(4, '2025-01-13 17:05', n => 6202), 'ENVIO_NO_ENCONTRADO', 'el comprador no carga costo');
select is(pg_temp.costo_en(4, '2025-01-13 17:05', n => 6205), 'ENVIO_NO_ENCONTRADO', 'ni un tercero');
select is(pg_temp.costo_en(4, '2025-01-13 17:05', n => null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.costo_en(4, '2025-01-13 17:05', c), 'COSTO_INVALIDO', 'costo ' || coalesce(c::text, 'nulo'))
  from unnest(array[null, 0, -5, 0.99, 999.01, 1000, 12.345, 'NaN']::numeric[]) c;
select is(pg_temp.est(4), 'pago_confirmado/h/por_cotizar:comprador:-', 'los rechazos no cambian nada');
select is(pg_temp.costo_en(4, '2025-01-13 17:05', 1), 'por_aprobar', 'desde Bs 1');
select is(pg_temp.costo_en(4, '2025-01-13 17:06', 999), 'por_aprobar', 'hasta Bs 999');
select is(pg_temp.costo_en(4, '2025-01-13 17:10', 12.50), 'por_aprobar', 'con dos decimales');
select is(pg_temp.costo_en(4, '2025-01-13 17:20', 12.5), 'por_aprobar', 'repetir el mismo costo');
select is((pg_temp.dato(4)).costo_en, pg_temp.lp('2025-01-13 17:10'), 'repetir no reinicia costo_en');
select is(pg_temp.costo_en(4, '2025-01-13 17:40', 20), 'por_aprobar', 'corrige justo antes de aprobar');
select is((pg_temp.dato(4)).costo_en, pg_temp.lp('2025-01-13 17:40'), 'corregir sí lo reinicia');
select is(pg_temp.aprobar_en(4, '2025-01-13 17:40:01', 12.5), 'COSTO_DISTINTO', 'el costo que vio ya no vale');
select is(pg_temp.aprobar_en(4, '2025-01-13 17:40', null), 'COSTO_DISTINTO', 'ni nulo');
select is(pg_temp.aprobar_en(4, '2025-01-13 17:40', 20, 6201), 'ENVIO_NO_ENCONTRADO', 'el vendedor no aprueba');
select is(pg_temp.aprobar_en(4, '2025-01-13 17:40', 20, 6205), 'ENVIO_NO_ENCONTRADO', 'ni un tercero');
select is(pg_temp.aprobar_en(4, '2025-01-13 17:40', 20, null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.costo_en(4, '2025-01-13 18:00', 21), 'PLAZO_VENCIDO', 'a la hora exacta no se carga');
select is(pg_temp.aprobar_en(4, '2025-01-13 18:00', 20), 'PLAZO_VENCIDO', 'ni se aprueba');
select is(pg_temp.aprobar_en(4, '2025-01-13 17:59:59', 20), 'aprobado', 'un segundo antes sí');
select is(pg_temp.aprobar_en(4, '2025-01-13 17:59:59', 20), 'aprobado', 'repetir responde igual');
select is(pg_temp.costo_en(4, '2025-01-13 17:59:59', 20), 'aprobado', 'repetir el costo tras aprobar');
select is(pg_temp.costo_en(4, '2025-01-13 17:59:59', 21), 'ENVIO_NO_COTIZABLE', 'aprobado no se corrige');
select is(pg_temp.est(4), 'pago_confirmado/h/aprobado:comprador:-', 'aprobar no pide nada');
select is((select concat_ws('|', monto, comision) from public.ordenes where id = pg_temp.o(4)), '100.00|7.00', 'el costo no entra a la venta');

-- ── "Ya lo pedí" ────────────────────────────────────────────────────────────
select is(pg_temp.pedido_en(4, '2025-01-13 17:44:59'), 'TODAVIA_NO', 'antes de los 15 no');
select is(pg_temp.pedido_en(4, '2025-01-13 17:45', 6202), 'ENVIO_NO_ENCONTRADO', 'el comprador no pide');
select is(pg_temp.pedido_en(4, '2025-01-13 17:45', 6205), 'ENVIO_NO_ENCONTRADO', 'ni un tercero');
select is(pg_temp.pedido_en(4, '2025-01-13 17:45', null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.pedido_en(4, '2025-01-13 19:00'), 'PLAZO_VENCIDO', 'una hora después justa no');
select is(pg_temp.pedido_en(4, '2025-01-13 17:45'), 'pedido', 'a los 15 justos');
select is(pg_temp.pedido_en(5, '2025-01-13 18:59:59'), 'pedido', 'hasta un segundo antes de la hora y una');
select is(pg_temp.pedido_en(4, '2025-01-13 19:30'), 'pedido', 'repetir responde igual');
select is((pg_temp.dato(4)).pedido_en, pg_temp.lp('2025-01-13 17:45'), 'sin reiniciar la fecha');
select is(pg_temp.aprobar_en(4, '2025-01-13 17:50', 20), 'pedido', 'aprobar lo ya pedido responde igual');
select is(pg_temp.tick('2025-01-13 20:00'), 0, 'pedido no vence');

-- ── Vencimientos y quién faltó ──────────────────────────────────────────────
select pg_temp.nueva(6, pg_temp.lp('2025-01-14 18:00'));
select is(pg_temp.tick('2025-01-14 17:00'), 1, 'crea');
select is(pg_temp.tick('2025-01-14 17:59:59'), 0, 'sin costo, un segundo antes sigue');
select is(pg_temp.tick('2025-01-14 18:00'), 1, 'a la hora no sale');
select is(pg_temp.est(6), 'coordinando/-/no_salio:comprador:vendedor', 'sin costo faltó el vendedor');
select is(pg_temp.tick('2025-01-14 18:00'), 0, 'idempotente');
select is(pg_temp.costo_en(6, '2025-01-14 17:59'), 'ENVIO_NO_COTIZABLE', 'cerrado no se cotiza');
select is(pg_temp.aprobar_en(6, '2025-01-14 17:59'), 'ENVIO_NO_APROBABLE', 'ni se aprueba');

-- Con 15 minutos justos faltó el comprador; con menos, el vendedor.
select pg_temp.nueva(7, pg_temp.lp('2025-01-15 18:00'));
select pg_temp.nueva(8, pg_temp.lp('2025-01-15 18:00'));
select pg_temp.nueva(9, pg_temp.lp('2025-01-15 18:00'));
select is(pg_temp.tick('2025-01-15 17:00'), 3, 'crea');
select is(pg_temp.costo_en(7, '2025-01-15 17:45'), 'por_aprobar', '15 minutos justos');
select is(pg_temp.costo_en(8, '2025-01-15 17:45:01'), 'por_aprobar', 'menos de 15');
select is(pg_temp.costo_en(9, '2025-01-15 17:10'), 'por_aprobar', 'a tiempo');
select is(pg_temp.costo_en(9, '2025-01-15 17:50', 19), 'por_aprobar', 'pero corregido tarde');
select is(pg_temp.tick('2025-01-15 17:59:59'), 0, 'siguen');
select is(pg_temp.tick('2025-01-15 18:00'), 3, 'vencen');
select is(pg_temp.est(7), 'coordinando/-/no_salio:comprador:comprador', 'no aprobó el comprador');
select is(pg_temp.est(8), 'coordinando/-/no_salio:comprador:vendedor', 'costo tarde');
select is(pg_temp.est(9), 'coordinando/-/no_salio:comprador:vendedor', 'corrección tarde');

-- Aprobado y nunca pedido: una hora después, faltó el vendedor.
select pg_temp.nueva(10, pg_temp.lp('2025-01-16 18:00'));
select pg_temp.nueva(11, pg_temp.lp('2025-01-16 18:00'), 'vendedor');
select pg_temp.tick('2025-01-16 17:00');
select pg_temp.costo_en(10, '2025-01-16 17:05');
select pg_temp.aprobar_en(10, '2025-01-16 17:06');
select is(pg_temp.tick('2025-01-16 18:00') + pg_temp.tick('2025-01-16 18:59:59'), 0, 'aprobado espera una hora más');
select is(pg_temp.tick('2025-01-16 19:00'), 2, 'vencen');
select is(pg_temp.est(10) || ' ' || pg_temp.est(11),
  'coordinando/-/no_salio:comprador:vendedor coordinando/-/no_salio:vendedor:vendedor', 'faltó el vendedor');
select is(pg_temp.faltas(10, 'vendedor') || '/' || pg_temp.faltas(10, 'comprador'), '1/0', 'cuenta por parte');

-- Hasta 5 minutos de atraso cuenta; más, nadie.
select pg_temp.nueva(12, pg_temp.lp('2025-01-17 18:00'));
select pg_temp.tick('2025-01-17 17:00');
select is(pg_temp.tick('2025-01-17 18:05'), 1, '5 minutos justos');
select is(pg_temp.est(12), 'coordinando/-/no_salio:comprador:vendedor', 'todavía cuenta');
select pg_temp.nueva(13, pg_temp.lp('2025-01-18 18:00'));
select pg_temp.nueva(14, pg_temp.lp('2025-01-18 18:00'));
select pg_temp.nueva(15, pg_temp.lp('2025-01-18 18:00'), 'vendedor');
select pg_temp.tick('2025-01-18 17:00');
select pg_temp.costo_en(14, '2025-01-18 17:05');
select is(pg_temp.tick('2025-01-18 18:05:01'), 2, 'más de 5 minutos');
select is(pg_temp.est(13) || ' ' || pg_temp.est(14),
  'coordinando/-/no_salio:comprador:- coordinando/-/no_salio:comprador:-', 'nadie');
select is(pg_temp.tick('2025-01-18 19:05:01'), 1, 'el aprobado, atrasado sobre su propio plazo');
select is(pg_temp.est(15), 'coordinando/-/no_salio:vendedor:-', 'nadie');

-- Sin envío y con el plazo pasado: se libera sin culpar a nadie.
select pg_temp.nueva(16, pg_temp.lp('2025-01-19 18:00'));
select pg_temp.nueva(17, pg_temp.lp('2025-01-19 18:00'), 'vendedor');
select is(pg_temp.tick('2025-01-19 18:30'), 2, 'tarea atrasada');
select is(pg_temp.est(16), 'coordinando/-/-', 'comprador: se libera');
select is(pg_temp.est(17), 'pago_confirmado/h/aprobado:vendedor:-', 'vendedor: todavía puede pedirlo');
select is(pg_temp.pedido_en(17, '2025-01-19 18:31'), 'pedido', 'lo pide');
select pg_temp.nueva(18, pg_temp.lp('2025-01-20 18:00'), 'vendedor');
select is(pg_temp.tick('2025-01-20 19:00'), 1, 'pasado todo plazo');
select is(pg_temp.est(18), 'coordinando/-/-', 'se libera');

-- ── Lo que no avanza ────────────────────────────────────────────────────────
select pg_temp.nueva(19, pg_temp.lp('2025-01-21 18:00'));
select pg_temp.suspender(6201);
select is(pg_temp.tick('2025-01-21 17:00'), 0, 'vendedor suspendido');
select pg_temp.suspender(6201, false);
select pg_temp.suspender(6202);
select is(pg_temp.tick('2025-01-21 17:00'), 0, 'comprador suspendido');
select pg_temp.suspender(6202, false);
reset role;
update public.ordenes set estado = 'cancelada' where id = pg_temp.o(19);
select is(pg_temp.tick('2025-01-21 17:00'), 0, 'cancelada');
update public.ordenes set estado = 'completada' where id = pg_temp.o(19);
select is(pg_temp.tick('2025-01-21 17:00'), 0, 'completada');
update public.ordenes set estado = 'entregado' where id = pg_temp.o(19);
select is(pg_temp.tick('2025-01-21 19:00'), 0, 'entregada');
select is(pg_temp.est(19), 'entregado/h/-', 'sin efectos');

-- Frenada con el envío abierto: al destrabarse tarde no se culpa a nadie.
select pg_temp.nueva(27, pg_temp.lp('2025-01-22 18:00'));
select pg_temp.tick('2025-01-22 17:00');
select pg_temp.costo_en(27, '2025-01-22 17:05');
select pg_temp.suspender(6201);
select is(pg_temp.aprobar_en(27, '2025-01-22 17:10'), 'ORDEN_NO_DISPONIBLE', 'no se aprueba contra suspendida');
select is(pg_temp.tick('2025-01-22 18:00'), 0, 'frenada');
select pg_temp.suspender(6201, false);
select is(pg_temp.tick('2025-01-22 18:30'), 1, 'destrabada');
select is(pg_temp.est(27), 'coordinando/-/no_salio:comprador:-', 'sin falta');

-- Con reclamo abierto.
select pg_temp.crear_orden(28);
select pg_temp.como(6202);
select pg_temp.elegir(28, 5);
select is(pg_temp.simular(pg_temp.qr(28)), 'pagado', 'paga');
insert into public.reclamos(orden_id, motivo, texto, created_at, vendedor_vence_en, remata_vence_en)
values (pg_temp.o(28), 'no_llego', 'No llegó.', now(), now() + interval '1 day', now() + interval '2 days');
update public.coordinacion_entrega set horario = pg_temp.lp('2025-01-23 18:00') where orden_id = pg_temp.o(28);
select is(pg_temp.tick('2025-01-23 17:00') + pg_temp.tick('2025-01-23 18:00'), 0, 'con reclamo');
select is(pg_temp.est(28), 'pago_confirmado/h/-', 'sin efectos');

-- ── Retiro en persona y falla aislada ───────────────────────────────────────
select pg_temp.crear_orden(29);
select pg_temp.agendar(29, pg_temp.lp('2025-01-24 18:00'), null, 'pickup');
select is(pg_temp.tick('2025-01-24 17:45') + pg_temp.tick('2025-01-24 19:00'), 0, 'retiro pagado: sin envío');
select is(pg_temp.est(29), 'pago_confirmado/h/-', 'ni se libera');

select pg_temp.nueva(30, pg_temp.lp('2025-01-25 18:00'));
select pg_temp.nueva(31, pg_temp.lp('2025-01-25 18:00'));
create function pg_temp.romper() returns trigger language plpgsql as $$
begin
  if new.orden_id = pg_temp.o(30) then raise exception 'rota'; end if;
  return new;
end $$;
create trigger romper before insert on public.envios for each row execute function pg_temp.romper();
select is(pg_temp.tick('2025-01-25 17:00'), 1, 'una falla no frena a las demás');
select is(pg_temp.est(30) || ' ' || pg_temp.est(31), 'pago_confirmado/h/- pago_confirmado/h/por_cotizar:comprador:-', 'solo la sana avanza');
drop trigger romper on public.envios;
select is(pg_temp.tick('2025-01-25 18:00'), 2, 'la que falló se recupera');
select is(pg_temp.est(30), 'coordinando/-/-', 'atrasada: libera sin pedir');

-- ── Subasta sin pagar una hora antes ────────────────────────────────────────
select pg_temp.crear_orden(32);
select pg_temp.agendar(32, pg_temp.lp('2025-01-26 18:00'), estado => 'pago_pendiente');
select pg_temp.crear_orden(33);
select pg_temp.agendar(33, pg_temp.lp('2025-01-26 18:00'), null, 'pickup', 'pago_pendiente');
select is(pg_temp.tick('2025-01-26 16:59:59'), 0, 'antes de la hora previa nada');
select is(pg_temp.tick('2025-01-26 17:00'), 2, 'a la hora previa justa libera envío y retiro');
select is(pg_temp.est(32) || ' ' || pg_temp.est(33), 'coordinando/-/- coordinando/-/-', 'liberados sin envío');
-- Sin proveedor de pagos no se libera, y el envío sigue su curso.
select pg_temp.proveedor_pagos(null);
select pg_temp.crear_orden(34);
select pg_temp.agendar(34, pg_temp.lp('2025-01-27 18:00'), estado => 'pago_pendiente');
select is(pg_temp.tick('2025-01-27 17:00'), 1, 'pago a mano: crea el envío');
select is(pg_temp.est(34), 'pago_pendiente/h/por_cotizar:comprador:-', 'sin liberar');
select is(pg_temp.tick('2025-01-27 18:00'), 1, 'y vence');
select pg_temp.proveedor_pagos('simulado');

-- ── Con las funciones públicas: cambiar en cada estado ──────────────────────
select pg_temp.crear_orden(20);
set local role authenticated;
select is(pg_temp.elegir(20, 5), 'pago_pendiente', 'elige');
select is(pg_temp.simular(pg_temp.qr(20)), 'pagado', 'paga');
reset role;
select pg_temp.mover(20, interval '50 minutes');
select lives_ok('select public.avanzar_envios()', 'la pública usa el reloj');
select is(pg_temp.est(20), 'pago_confirmado/h/por_cotizar:comprador:-', 'por cotizar');
set local role authenticated;
select pg_temp.como(6202);
select is((select count(*)::int from public.envios where orden_id = pg_temp.o(20)), 1, 'el comprador lo lee');
select throws_ok('update public.envios set costo = 1', '42501', null, 'no escribe');
select pg_temp.como(6201);
select is((select count(*)::int from public.envios where orden_id = pg_temp.o(20)), 1, 'el vendedor lo lee');
select pg_temp.como(6205);
select is((select count(*)::int from public.envios), 0, 'un tercero no');
select is(pg_temp.cambiar(20, 8), 'pago_confirmado', 'cambiar por cotizar');
select is(pg_temp.est(20), 'pago_confirmado/h/cancelado:comprador:-', 'cancela sin falta');
reset role;
select pg_temp.mover(20, interval '50 minutes');
select pg_temp.tarea();
set local role authenticated;
select is(pg_temp.costo(20), 'por_aprobar', 'carga el costo');
select is(pg_temp.cambiar(20, 8), 'pago_confirmado', 'cambiar por aprobar');
select is(pg_temp.aprobar(20), 'ENVIO_NO_APROBABLE', 'el cancelado no se aprueba');
reset role;
select pg_temp.mover(20, interval '50 minutes');
select pg_temp.tarea();
set local role authenticated;
select is(pg_temp.costo(20), 'por_aprobar', 'carga');
select is(pg_temp.aprobar(20), 'aprobado', 'aprueba');
select is(pg_temp.pedido(20), 'TODAVIA_NO', 'faltan más de 15 minutos');
select is(pg_temp.cambiar(20, 9, 6201), 'pago_confirmado', 'aprobado sin pedir se cambia');
select is(pg_temp.est(20), 'pago_confirmado/h/cancelado:comprador:-,cancelado:comprador:-,cancelado:comprador:-', 'cancela la aprobación');
reset role;
select pg_temp.mover(20, interval '50 minutes');
select pg_temp.tarea();
set local role authenticated;
select is(pg_temp.costo(20), 'por_aprobar', 'carga');
select is(pg_temp.aprobar(20), 'aprobado', 'aprueba');
reset role;
select pg_temp.mover(20, interval '-1 minute');
set local role authenticated;
select is(pg_temp.cambiar(20, 9), 'HORARIO_EMPEZADO', 'aprobado con la hora pasada no se cambia');
reset role;
select pg_temp.mover(20, interval '10 minutes');
set local role authenticated;
select is(pg_temp.pedido(20), 'pedido', 'lo pide');
select is(pg_temp.cambiar(20, 9), 'ENVIO_PEDIDO', 'pedido no se cambia');
select is(pg_temp.cambiar(20, 9, 6201), 'ENVIO_PEDIDO', 'tampoco el vendedor');

-- ── Viaje fallido ───────────────────────────────────────────────────────────
select is(pg_temp.fallo(20), 'TODAVIA_NO', 'antes de la hora no');
reset role;
select pg_temp.mover(20, interval '0');
set local role authenticated;
select is(pg_temp.fallo(20, 'yango'), 'FALTO_INVALIDO', 'comprador o vendedor');
select is(pg_temp.fallo(20, null), 'FALTO_INVALIDO', 'nulo no');
select is(pg_temp.fallo(20, n => 6202), 'ORDEN_NO_ENCONTRADA', 'solo el vendedor');
select is(pg_temp.fallo(20, n => 6205), 'ORDEN_NO_ENCONTRADA', 'ni un tercero');
select is(pg_temp.fallo(20, n => null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.fallo(20), 'coordinando', 'informa que faltó el comprador');
select is(pg_temp.est(20), 'coordinando/-/cancelado:comprador:-,cancelado:comprador:-,cancelado:comprador:-,fallido:comprador:comprador', 'libera');
select is(pg_temp.faltas(20, 'comprador'), 1, 'cuenta la falta');
select is(pg_temp.fallo(20), 'coordinando', 'repetir responde igual');
select is(pg_temp.fallo(20, 'vendedor'), 'ENVIO_YA_INFORMADO', 'no se cambia quién faltó');
select is(pg_temp.elegir(20, 6), 'pago_confirmado', 'compra pagada elige de nuevo: no paga otra vez');
select is(pg_temp.qr(20), null, 'ni puede crear otro QR');
select is(pg_temp.pagos(20), 'pagado/retenido', 'una sola vez pagada');
reset role;
select is(pg_temp.pedir(20), 'pedido', 'nuevo envío pedido');
reset role;
select pg_temp.mover(20, interval '-1 minute');
set local role authenticated;
select is(pg_temp.fallo(20, 'vendedor'), 'coordinando', 'ahora faltó el vendedor');
select is(pg_temp.faltas(20, 'comprador') || '/' || pg_temp.faltas(20, 'vendedor'), '1/1', 'una cada uno');
select pg_temp.como(6202);
select is(public.horarios_disponibles(pg_temp.o(20))->>'paga', 'vendedor', 'el próximo lo paga quien faltó');
select is(pg_temp.elegir(20, 6), 'pago_confirmado', 'elige');
select is((select paga_envio from public.coordinacion_entrega where orden_id = pg_temp.o(20)), 'vendedor', 'queda fijo');
select is(pg_temp.cambiar(20, 7), 'pago_confirmado', 'cambiar lo conserva');
reset role;
select is(pg_temp.pedir(20), 'pedido', 'sale sin aprobación');
select is((select concat_ws(':', estado, paga) from pg_temp.dato(20)), 'pedido:vendedor', 'paga el vendedor');
select pg_temp.mover(20, interval '-1 minute');
set local role authenticated;
select is(pg_temp.fallo(20, 'comprador'), 'coordinando', 'falla otra vez');
select is(pg_temp.faltas(20, 'comprador'), 2, 'dos faltas del comprador');
select pg_temp.como(6202);
select is(public.horarios_disponibles(pg_temp.o(20))->>'paga', 'comprador', 'vuelve a pagar quien faltó');

-- Un envío que no sale no cambia quién paga.
select is(pg_temp.elegir(20, 6), 'pago_confirmado', 'elige');
reset role;
select pg_temp.mover(20, interval '50 minutes');
select pg_temp.tarea();
select pg_temp.mover(20, interval '-1 minute');
select pg_temp.tarea();
select is((pg_temp.dato(20)).falto, 'vendedor', 'no salió por el vendedor');
select pg_temp.como(6202);
select is(public.horarios_disponibles(pg_temp.o(20))->>'paga', 'comprador', 'sigue pagando quien faltó al viaje');
set local role authenticated;

-- Falta del comprador y después paga él aunque el envío sea gratis.
select pg_temp.como(6201);
select public.guardar_envios('Calle Retiro 1', 'vendedor', true,
  (select jsonb_agg(jsonb_build_object('dia', d, 'desde', 0, 'hasta', 24)) from generate_series(1,7) d));
select is(pg_temp.elegir(20, 6), 'pago_confirmado', 'elige');
select is((select paga_envio from public.coordinacion_entrega c, pg_temp.como(6202) where orden_id = pg_temp.o(20)),
  'comprador', 'paga quien faltó aunque el vendedor ofrezca gratis');
select pg_temp.como(6201);
select public.guardar_envios('Calle Retiro 1', 'comprador', true,
  (select jsonb_agg(jsonb_build_object('dia', d, 'desde', 0, 'hasta', 24)) from generate_series(1,7) d));

-- ── Un solo envío activo ────────────────────────────────────────────────────
reset role;
select pg_temp.crear_orden(21);
insert into public.envios(orden_id, horario, paga) values (pg_temp.o(21), now(), 'comprador');
select throws_ok($$insert into public.envios(orden_id, horario, paga) values (pg_temp.o(21), now(), 'comprador')$$,
  '23505', null, 'un solo envío activo por orden');

-- ── Pago tardío tras liberar el horario ─────────────────────────────────────
select pg_temp.crear_orden(24);
set local role authenticated;
select is(pg_temp.elegir(24, 5), 'pago_pendiente', 'elige');
select set_config('test.qr', pg_temp.qr(24)::text, true);
reset role;
select pg_temp.mover(24, interval '59 minutes');
select pg_temp.tarea();
select is(pg_temp.est(24), 'coordinando/-/-', 'liberado');
select is(pg_temp.pagos(24), 'anulado/-', 'QR anulado');
set local role authenticated;
select is(pg_temp.simular(current_setting('test.qr')::uuid), 'pagado', 'el pago tardío vale');
select is(pg_temp.est(24), 'coordinando/-/-', 'falta elegir horario');
select is(pg_temp.pagos(24), 'pagado/retenido', 'la plata queda retenida');
select is(pg_temp.simular(current_setting('test.qr')::uuid), 'pagado', 'aviso repetido');
select is(pg_temp.qr(24), null, 'no se paga dos veces');
select is(pg_temp.elegir(24, 6), 'pago_confirmado', 'elige otro horario y queda pagada');
select is(pg_temp.pagos(24), 'pagado/retenido', 'sin otro cobro');

-- Dos QR pagados tarde: el segundo se devuelve.
select pg_temp.crear_orden(25);
select is(pg_temp.elegir(25, 5), 'pago_pendiente', 'elige');
select set_config('test.qr', pg_temp.qr(25)::text, true);
reset role;
update public.pagos set vence_en = clock_timestamp() where id = current_setting('test.qr')::uuid;
set local role authenticated;
select set_config('test.qr2', pg_temp.qr(25)::text, true);
reset role;
select pg_temp.mover(25, interval '59 minutes');
select pg_temp.tarea();
set local role authenticated;
select is(pg_temp.simular(current_setting('test.qr2')::uuid), 'pagado', 'el primero vale');
select is(pg_temp.simular(current_setting('test.qr')::uuid), 'a_devolver', 'el segundo se devuelve');
select is(pg_temp.pagos(25), 'pagado,a_devolver/retenido', 'un solo cobro');

-- La vía anterior de coordinación tampoco vuelve a pedir el pago.
select pg_temp.como(6202);
select is(public.proponer_entrega(pg_temp.o(25), 'delivery', 'Calle 2', now() + interval '1 day')->>'ok', 'true', 'propone');
select pg_temp.como(6201);
select is(public.confirmar_entrega(pg_temp.o(25),
  (select revision from public.coordinacion_entrega where orden_id = pg_temp.o(25)))->>'ok', 'true', 'confirma');
select is(pg_temp.est(25), 'pago_confirmado/h/-', 'pagada queda confirmada');

-- ── Cuentas restringidas ────────────────────────────────────────────────────
reset role;
select pg_temp.crear_orden(26);
select pg_temp.agendar(26, clock_timestamp() + interval '10 minutes');
select pg_temp.tarea();
select pg_temp.suspender(6201);
set local role authenticated;
select is(pg_temp.costo(26), 'CUENTA_RESTRINGIDA', 'suspendido no carga costo');
select is(pg_temp.pedido(26), 'CUENTA_RESTRINGIDA', 'ni pide');
select is(pg_temp.fallo(26), 'CUENTA_RESTRINGIDA', 'ni informa');
select is(pg_temp.aprobar(26), 'ENVIO_NO_APROBABLE', 'no hay costo que aprobar');
reset role;
select pg_temp.suspender(6202);
set local role authenticated;
select is(pg_temp.aprobar(26), 'CUENTA_RESTRINGIDA', 'ni aprueba');
select pg_temp.como(6202);
select is((select count(*)::int from public.envios), 0, 'ni lee');

select * from finish();
rollback;
