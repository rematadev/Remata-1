-- Retención del dinero: entrega, confirmación, liberación, reclamo y resolución de Remata.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;

-- Orden k: producto 5100+k, subasta 5200+k, orden 5300+k. Ruta de evidencia: <quien sube>/<orden>/<archivo>.
create function pg_temp.o(k int) returns uuid language sql as $$ select pg_temp.uid(5300 + k) $$;
create function pg_temp.ruta(n int, k int, f int) returns text language sql
as $$ select pg_temp.uid(n) || '/' || pg_temp.o(k) || '/' || pg_temp.uid(6000 + f) || '.jpg' $$;
create function pg_temp.subir(n int, k int, f int) returns void language sql
as $$ insert into storage.objects(bucket_id, name, owner_id) values ('evidencia-ordenes', pg_temp.ruta(n,k,f), pg_temp.uid(n)::text) $$;

create function pg_temp.crear_orden(k int, vendedor int default 4901, comprador int default 4902, monto numeric default 100)
returns void language sql security definer as $$
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(5100+k), pg_temp.uid(vendedor), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
  values (pg_temp.uid(5200+k), pg_temp.uid(5100+k), pg_temp.uid(vendedor), 'finalizada', monto, 10,'BOB', now() - interval '2 days', now() - interval '1 day');
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
  values (pg_temp.o(k), pg_temp.uid(5200+k), pg_temp.uid(5100+k), pg_temp.uid(vendedor), pg_temp.uid(comprador), monto,
    public.calcular_comision(monto), 'pago_pendiente');
$$;
-- Paga con el flujo real de T1; deja la sesión en quien compra.
create function pg_temp.pagar(k int, comprador int default 4902) returns text language plpgsql as $$
declare x jsonb;
begin
  perform pg_temp.como(comprador);
  x := public.crear_pago_orden(pg_temp.o(k));
  return public.simular_pago((x->>'pago_id')::uuid)->>'estado';
end $$;
create function pg_temp.nueva(k int, vendedor int default 4901) returns text language plpgsql as $$
begin
  perform pg_temp.crear_orden(k, vendedor);
  return pg_temp.pagar(k);
end $$;

create function pg_temp.cod(x jsonb) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'estado', x->>'ok') $$;
create function pg_temp.entregar(k int, vendedor int default 4901) returns text language plpgsql as $$
begin
  perform pg_temp.como(vendedor);
  return pg_temp.cod(public.marcar_entregado(pg_temp.o(k)));
end $$;
-- Entrega registrada antes, con foto.
create function pg_temp.con_foto(k int, f int) returns void language sql security definer
as $$
  insert into moderacion.evidencias(path, orden_id) values (pg_temp.ruta(4901,k,f), pg_temp.o(k));
  update public.entregas set foto_path = pg_temp.ruta(4901,k,f) where orden_id = pg_temp.o(k);
$$;
create function pg_temp.confirmar(k int, n int default 4902) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.confirmar_recepcion(pg_temp.o(k)));
end $$;
create function pg_temp.reclamar(k int, motivo text default 'roto', fotos int[] default null, texto text default 'Llegó mal.', n int default 4902)
returns text language plpgsql as $$
declare f int; rutas text[] := '{}';
begin
  perform pg_temp.como(n);
  if fotos is null then fotos := case when motivo = 'no_llego' then '{}'::int[] else array[k * 10 + 1] end; end if;
  foreach f in array fotos loop
    if not exists (select 1 from storage.objects where name = pg_temp.ruta(n,k,f)) then perform pg_temp.subir(n,k,f); end if;
    rutas := rutas || pg_temp.ruta(n,k,f);
  end loop;
  return pg_temp.cod(public.abrir_reclamo(pg_temp.o(k), motivo, texto, rutas));
end $$;
create function pg_temp.resolver(k int, decision text, explicacion text default 'Revisamos las fotos.', n int default 4906)
returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.resolver_caso(pg_temp.o(k), decision, explicacion));
end $$;

-- Lecturas sin RLS: cobro:orden:pago.
create function pg_temp.est(k int) returns text language sql security definer as $$
  select coalesce((select estado::text from public.cobros where orden_id = pg_temp.o(k)), '-') || ':' || o.estado
    || ':' || coalesce((select string_agg(estado::text, ',' order by estado) from public.pagos where orden_id = o.id), '-')
    from public.ordenes o where o.id = pg_temp.o(k) $$;
create function pg_temp.reclamo(k int) returns text language sql security definer
as $$ select estado::text from public.reclamos where orden_id = pg_temp.o(k) $$;
create function pg_temp.vencer_entrega(k int) returns void language sql security definer
as $$ update public.entregas set libera_en = clock_timestamp() - interval '1 microsecond' where orden_id = pg_temp.o(k) $$;
-- Corre todas las tareas programadas y cuenta los cobros que liberaron: ninguna debe liberar.
create function pg_temp.cron() returns int language plpgsql security definer as $$
declare v_comando text; v_antes int;
begin
  select count(*) into v_antes from public.cobros where estado in ('por_pagar', 'pagado');
  for v_comando in select command from cron.job loop execute v_comando; end loop;
  return (select count(*) from public.cobros where estado in ('por_pagar', 'pagado')) - v_antes;
end $$;
-- Punto elegido, con media hora de franja; sin ambos, una propuesta vieja a medio confirmar.
create function pg_temp.coordinar(k int, horario timestamptz, ambos boolean default true) returns void language sql security definer as $$
  insert into public.coordinacion_entrega(orden_id, forma, horario, horario_fin, lugar, propuesto_por,
    confirmado_comprador_en, confirmado_vendedor_en)
  values (pg_temp.o(k), case when ambos then 'punto' end, horario, case when ambos then horario + interval '30 minutes' end,
    case when ambos then 'Plaza principal' end, pg_temp.uid(4902), now(), case when ambos then now() end)
$$;
create function pg_temp.suspender(n int, si boolean default true) returns void language plpgsql security definer as $$
begin
  if si then insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(n), 'en_revision');
  else delete from moderacion.cuentas where usuario_id = pg_temp.uid(n); end if;
end $$;
create function pg_temp.envejecer(n int, k int, f int) returns void language sql security definer
as $$ update storage.objects set created_at = now() - interval '25 hours' where name = pg_temp.ruta(n,k,f) $$;

-- 4901 y 4907 venden, 4902 compra, 4905 tercero, 4906 administra
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(4901,4907) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7490' || n, 'Nombre Apellido' from generate_series(4901,4907) n;
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(4906));
update moderacion.pagos_config set proveedor = 'simulado';

select is((select public::text || file_size_limit || allowed_mime_types::text from storage.buckets where id='evidencia-ordenes'),
  'false5242880{image/jpeg}', 'bucket privado, 5 MB, solo JPG');
set local role authenticated;

-- El cobro nace al acreditarse, con los montos de la orden.
select pg_temp.crear_orden(1);
select is(pg_temp.est(1), '-:pago_pendiente:-', 'sin pago no hay cobro');
select is(pg_temp.pagar(1), 'pagado', 'paga');
select is(pg_temp.est(1), 'retenido:pago_confirmado:pagado', 'retenido');
reset role;
select is((select array[monto, comision, neto] from public.cobros where orden_id = pg_temp.o(1)), array[100, 7, 93]::numeric(12,2)[], 'copiados de la orden');
-- También en una venta de live.
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
values (pg_temp.uid(5190), pg_temp.uid(4901), 'otros','otros-otros','Del live','Descripción.','buen_estado','borrador',50);
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values (pg_temp.uid(5191),pg_temp.uid(4901),'Live','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en) values (pg_temp.uid(5192),pg_temp.uid(5191),pg_temp.uid(5190),200,1,now());
set local role authenticated;
select pg_temp.como(4902);
select public.simular_pago((public.crear_pago_reserva((public.reservar_producto_live(pg_temp.uid(5192), 200)->>'reserva_id')::uuid)->>'pago_id')::uuid);
reset role;
select is((select c.estado::text || ':' || c.neto || ':' || o.estado from public.cobros c join public.ordenes o on o.id = c.orden_id
  where o.producto_id = pg_temp.uid(5190)), 'retenido:186.00:pendiente_coordinacion', 'la venta del live también retiene');
set local role authenticated;

-- Órdenes a mano: quedan fuera y sin cambios.
select pg_temp.crear_orden(2);
reset role;
update public.ordenes set estado = 'pago_confirmado' where id = pg_temp.o(2);
set local role authenticated;
select is(pg_temp.entregar(2), 'SIN_PAGO_QR', 'sin QR no registra entrega');
select is(pg_temp.confirmar(2), 'SIN_PAGO_QR', 'ni confirma');
select is(pg_temp.reclamar(2, 'no_llego'), 'SIN_PAGO_QR', 'ni reclama');
select is(pg_temp.resolver(2, 'pagar_vendedor'), 'SIN_PAGO_QR', 'ni resuelve');
select is(pg_temp.est(2), '-:pago_confirmado:-', 'intacta');

-- Entrega.
select pg_temp.como(4902);
select throws_ok('select pg_temp.subir(4902,1,11)', '42501', null, 'antes de la entrega quien compra no sube');
select pg_temp.crear_orden(3);
select is(pg_temp.entregar(3), 'SIN_PAGO_QR', 'orden sin pagar');
select throws_ok('select pg_temp.subir(4901,3,30)', '42501', null, 'ni se sube para una orden sin pago por QR');
select pg_temp.como(4901);
select lives_ok('select pg_temp.subir(4901,1,10)', 'sube evidencia');
select is(pg_temp.entregar(1, 4902), 'ORDEN_NO_ENCONTRADA', 'quien compra no registra');
select is(pg_temp.entregar(1, 4905), 'ORDEN_NO_ENCONTRADA', 'ni un tercero');
select is(pg_temp.entregar(1), 'entregado', 'registra la entrega');
select is(pg_temp.est(1), 'retenido:entregado:pagado', 'entregado');
reset role;
select is((select libera_en - registrada_en from public.entregas where orden_id = pg_temp.o(1)), interval '24 hours', 'libera en 24 horas');
set local role authenticated;
select pg_temp.como(4901);
select is(pg_temp.entregar(1), 'entregado', 'repetir responde igual');
select is(pg_temp.nueva(4), 'pagado', 'otra orden');
reset role;
update public.ordenes set estado = 'en_camino' where id = pg_temp.o(4);
set local role authenticated;
select is(pg_temp.entregar(4), 'entregado', 'en camino también');

-- Confirmación.
select is(pg_temp.confirmar(1, 4901), 'ORDEN_NO_ENCONTRADA', 'el vendedor no confirma');
select is(pg_temp.confirmar(1, 4905), 'ORDEN_NO_ENCONTRADA', 'ni un tercero');
select is(pg_temp.confirmar(1), 'completada', 'recibí mi producto');
select is(pg_temp.est(1), 'por_pagar:completada:pagado', 'dinero liberado');
select is(pg_temp.confirmar(1), 'completada', 'confirmar dos veces');
reset role;
select ok((select liberado_en is not null from public.cobros where orden_id = pg_temp.o(1)), 'con fecha');
select is(moderacion.liberar_cobro(pg_temp.o(1)), false, 'no se libera dos veces');
set local role authenticated;
select is(pg_temp.reclamar(1, 'roto', '{}'), 'COBRO_CERRADO', 'no se reclama tras confirmar');
select is(pg_temp.nueva(5), 'pagado', 'sin entrega');
select is(pg_temp.confirmar(5), 'SIN_ENTREGA', 'no se confirma sin entrega');

-- A las 24 horas la plata no se libera sola.
select is(pg_temp.nueva(6), 'pagado', 'orden 6');
select is(pg_temp.entregar(6), 'entregado', 'entregada');
select is(pg_temp.cron(), 0, 'antes del plazo no libera');
select pg_temp.vencer_entrega(6);
select is(pg_temp.reclamar(6, 'roto', '{}'), 'FOTO_INVALIDA', 'después del plazo el reclamo sigue pidiendo foto');
select is(pg_temp.cron(), 0, 'vencido el plazo tampoco libera');
select is(pg_temp.est(6), 'retenido:entregado:pagado', 'sigue retenido');
select is(pg_temp.reclamar(6), 'true', 'y todavía se puede reclamar');
select is(pg_temp.est(6), 'frenado:entregado:pagado', 'frenado');
reset role;
select is((select count(*)::int from cron.job where jobname = 'liberar-cobros-vencidos'), 0, 'sin tarea que libere');
set local role authenticated;

-- Reclamo después de la entrega.
select is(pg_temp.nueva(7), 'pagado', 'orden 7');
select is(pg_temp.entregar(7), 'entregado', 'entregada');
select is(pg_temp.reclamar(7, 'me_arrepenti'), 'MOTIVO_INVALIDO', 'arrepentirse no es motivo');
select is(pg_temp.reclamar(7, 'roto', null, '   '), 'TEXTO_INVALIDO', 'texto obligatorio');
select is(pg_temp.reclamar(7, 'roto', null, repeat('a', 1001)), 'TEXTO_INVALIDO', 'con límite');
select is(pg_temp.reclamar(7, 'roto', '{}'), 'FOTO_INVALIDA', 'roto exige foto');
select is(pg_temp.reclamar(7, 'no_es_lo_que_compre', '{}'), 'FOTO_INVALIDA', 'otro producto exige foto');
select is(pg_temp.reclamar(7, 'falta_algo', '{}'), 'FOTO_INVALIDA', 'faltante exige foto');
select is(pg_temp.reclamar(7, 'roto', '{701,702,703,704,705,706}'), 'FOTO_INVALIDA', 'hasta 5');
select is(pg_temp.reclamar(7, 'roto', '{701,701}'), 'FOTO_INVALIDA', 'sin repetidas');
select pg_temp.como(4902);
select is(pg_temp.cod(public.abrir_reclamo(pg_temp.o(7), 'roto', 'x', array[pg_temp.ruta(4901,7,70)])), 'FOTO_INVALIDA', 'no con la foto del vendedor');
select pg_temp.como(4902);
select is(pg_temp.cod(public.abrir_reclamo(pg_temp.o(7), 'roto', 'x', array[pg_temp.ruta(4902,7,799)])), 'FOTO_INVALIDA', 'la foto tiene que existir');
select lives_ok('select pg_temp.subir(4902,6,69)', 'foto de la orden 6');
select is(pg_temp.cod(public.abrir_reclamo(pg_temp.o(7), 'roto', 'x', array[pg_temp.ruta(4902,6,69)])), 'FOTO_INVALIDA', 'no sirve la foto de otra orden');
select lives_ok('select pg_temp.subir(4902,7,798)', 'sube una');
select pg_temp.envejecer(4902,7,798);
select is(pg_temp.reclamar(7, 'roto', '{798}'), 'FOTO_INVALIDA', 'ni una foto vieja que la limpieza puede borrar');
select pg_temp.como(4901);
select is(pg_temp.cod(public.abrir_reclamo(pg_temp.o(7), 'roto', 'x', array[pg_temp.ruta(4902,7,701)])), 'ORDEN_NO_ENCONTRADA', 'el vendedor no reclama');
select is(pg_temp.reclamo(7), null, 'nada quedó abierto');
select is(pg_temp.reclamar(7, 'roto', '{701,702}'), 'true', 'reclama');
select is(pg_temp.est(7), 'frenado:entregado:pagado', 'dinero frenado');
reset role;
select is((select array[vendedor_vence_en - created_at, remata_vence_en - created_at] from public.reclamos where orden_id = pg_temp.o(7)),
  array[interval '24 hours', interval '48 hours'], 'plazos');
set local role authenticated;
select is(pg_temp.reclamar(7, 'roto', '{701,702}'), 'true', 'repetir es inofensivo');
select is(pg_temp.reclamar(7, 'falta_algo', '{703}'), 'RECLAMO_YA_EXISTE', 'uno por orden');
select pg_temp.vencer_entrega(7);
select is(pg_temp.cron(), 0, 'con reclamo no libera');
select is(pg_temp.reclamar(7, 'roto', '{701,702}'), 'true', 'repetir después del plazo también');

-- Agregar información.
select pg_temp.como(4902);
select lives_ok('select pg_temp.subir(4902,7,710)', 'sube más');
select is(pg_temp.cod(public.agregar_info_reclamo(pg_temp.o(7), '', '{}')), 'TEXTO_INVALIDO', 'con texto');
select is(pg_temp.cod(public.agregar_info_reclamo(pg_temp.o(7), 'Más', array[pg_temp.ruta(4902,7,701)])), 'FOTO_INVALIDA', 'no reusa fotos');
select is(pg_temp.cod(public.agregar_info_reclamo(pg_temp.o(7), 'Más', array[pg_temp.ruta(4902,7,710)])), 'true', 'agrega');
select is(pg_temp.cod(public.agregar_info_reclamo(pg_temp.o(7), 'Más', array[pg_temp.ruta(4902,7,710)])), 'true', 'repetido');
select is((select count(*)::int from public.reclamo_agregados), 1, 'sin duplicar');
select is((select count(public.agregar_info_reclamo(pg_temp.o(7), 'Dato ' || n, '{}')->>'ok')::int from generate_series(2,5) n), 4, 'hasta 5');
select is(pg_temp.cod(public.agregar_info_reclamo(pg_temp.o(7), 'Sexto', '{}')), 'LIMITE_AGREGADOS', 'no más');
select pg_temp.como(4901);
select is(pg_temp.cod(public.agregar_info_reclamo(pg_temp.o(7), 'x', '{}')), 'ORDEN_NO_ENCONTRADA', 'solo quien reclamó');

-- Versión del vendedor.
select pg_temp.como(4902);
select is(pg_temp.cod(public.responder_reclamo(pg_temp.o(7), 'x', '{}')), 'ORDEN_NO_ENCONTRADA', 'solo el vendedor');
select pg_temp.como(4901);
select is(pg_temp.cod(public.responder_reclamo(pg_temp.o(5), 'x', '{}')), 'SIN_RECLAMO', 'sin reclamo no');
select is(pg_temp.cod(public.responder_reclamo(pg_temp.o(7), ' ', '{}')), 'TEXTO_INVALIDO', 'texto obligatorio');
select lives_ok('select pg_temp.subir(4901,7,720)', 'sube su foto');
select is(pg_temp.cod(public.responder_reclamo(pg_temp.o(7), 'Salió sano.', array[pg_temp.ruta(4901,7,720)])), 'true', 'responde');
select is(pg_temp.cod(public.responder_reclamo(pg_temp.o(7), 'Salió sano.', array[pg_temp.ruta(4901,7,720)])), 'true', 'repetido');
select is(pg_temp.cod(public.responder_reclamo(pg_temp.o(7), 'Otra cosa', '{}')), 'VERSION_YA_ENVIADA', 'una sola vez');
select throws_ok('select pg_temp.subir(4901,7,721)', '42501', null, 'ya no sube');

-- Resolver: pagar al vendedor. Vencer el plazo de Remata no decide solo.
reset role;
update public.reclamos set remata_vence_en = now() - interval '1 day' where orden_id = pg_temp.o(7);
set local role authenticated;
select is(pg_temp.cron(), 0, 'atrasado no libera ni devuelve');
select is(pg_temp.resolver(7, 'pagar_vendedor', 'x', 4901), 'NO_AUTORIZADO', 'el vendedor no resuelve');
select is(pg_temp.resolver(7, 'pagar_vendedor', 'x', 4902), 'NO_AUTORIZADO', 'ni quien compra');
select is(pg_temp.resolver(7, 'partir'), 'DECISION_INVALIDA', 'decisión conocida');
select is(pg_temp.resolver(7, 'pagar_vendedor', '  '), 'TEXTO_INVALIDO', 'con explicación');
select is(pg_temp.resolver(7, 'pagar_vendedor', repeat('a', 501)), 'TEXTO_INVALIDO', 'de hasta 500');
select is(pg_temp.resolver(7, 'pagar_vendedor'), 'true', 'resuelve a favor del vendedor');
select is(array[pg_temp.est(7), pg_temp.reclamo(7)], array['por_pagar:completada:pagado', 'resuelto_vendedor'], 'liberado');
select is(pg_temp.resolver(7, 'pagar_vendedor'), 'true', 'repetido');
select is(pg_temp.resolver(7, 'devolver_comprador'), 'CASO_CERRADO', 'una sola vez');
reset role;
select is((select actor_id::text || ':' || accion from moderacion.eventos where objetivo_tipo = 'orden' and objetivo_id = pg_temp.o(7)),
  pg_temp.uid(4906) || ':pagar_vendedor', 'queda quién y qué, una vez');
set local role authenticated;
select pg_temp.como(4902);
select is((select explicacion from public.resoluciones where orden_id = pg_temp.o(7)), 'Revisamos las fotos.', 'quien compra la lee');
select pg_temp.como(4901);
select is((select explicacion from public.resoluciones where orden_id = pg_temp.o(7)), 'Revisamos las fotos.', 'quien vende también');
select is(pg_temp.cod(public.responder_reclamo(pg_temp.o(7), 'Tarde', '{}')), 'VERSION_YA_ENVIADA', 'ya estaba');

-- "No me llegó" antes de la entrega, y devolución.
select is(pg_temp.nueva(8), 'pagado', 'orden 8');
select is(pg_temp.reclamar(8, 'no_llego'), 'TODAVIA_NO', 'sin horario acordado');
select pg_temp.coordinar(8, now() + interval '1 hour');
select is(pg_temp.reclamar(8, 'no_llego'), 'TODAVIA_NO', 'el horario no pasó');
reset role;
update public.coordinacion_entrega set horario = now() - interval '1 hour', horario_fin = now() - interval '30 minutes'
 where orden_id = pg_temp.o(8);
set local role authenticated;
select is(pg_temp.reclamar(8, 'roto', '{}'), 'SIN_ENTREGA', 'antes de la entrega solo no_llego');
select is(pg_temp.nueva(9), 'pagado', 'orden 9');
select pg_temp.coordinar(9, now() - interval '1 hour', false);
select is(pg_temp.reclamar(9, 'no_llego'), 'TODAVIA_NO', 'una propuesta a medio confirmar no es un punto elegido');
select is(pg_temp.reclamar(8, 'no_llego'), 'true', 'no me llegó, sin fotos');
select pg_temp.como(4901);
select lives_ok('select pg_temp.subir(4901,8,80)', 'sube para su versión');
select is(pg_temp.entregar(8), 'RECLAMO_ABIERTO', 'con reclamo no registra entrega');
reset role;
update public.reclamos set vendedor_vence_en = clock_timestamp() where orden_id = pg_temp.o(8);
set local role authenticated;
select pg_temp.como(4901);
select is(pg_temp.cod(public.responder_reclamo(pg_temp.o(8), 'Tarde', '{}')), 'PLAZO_VENCIDO', 'venció su plazo');
select throws_ok('select pg_temp.subir(4901,8,81)', '42501', null, 'ni sube');
select is(pg_temp.resolver(8, 'devolver_comprador', 'No hay prueba de entrega.'), 'true', 'devuelve');
select is(array[pg_temp.est(8), pg_temp.reclamo(8)], array['devuelto:cancelada:a_devolver', 'resuelto_comprador'], 'a devolver y cancelada');
select is(pg_temp.confirmar(8), 'COBRO_CERRADO', 'ya no se confirma');
select is(pg_temp.entregar(8), 'COBRO_CERRADO', 'ni se entrega');
reset role;
select is((select p.estado::text || ':' || s.estado from public.productos p join public.subastas s on s.producto_id = p.id
  where p.id = pg_temp.uid(5108)), 'reservado:finalizada', 'el producto no vuelve a la venta');
set local role authenticated;

-- Se arregló: confirmar desde un reclamo.
select pg_temp.coordinar(5, now() - interval '1 hour');
select is(pg_temp.reclamar(5, 'no_llego'), 'true', 'reclama');
select is(pg_temp.confirmar(5), 'completada', 'no_llego abierto: confirma sin entrega');
select is(array[pg_temp.est(5), pg_temp.reclamo(5)], array['por_pagar:completada:pagado', 'cerrado_comprador'], 'a favor del vendedor');
select is(pg_temp.resolver(5, 'devolver_comprador'), 'CASO_CERRADO', 'Remata ya no decide');
select pg_temp.como(4901);
select is(pg_temp.cod(public.responder_reclamo(pg_temp.o(5), 'x', '{}')), 'RECLAMO_CERRADO', 'ni responde el vendedor');
select pg_temp.como(4902);
select is(pg_temp.cod(public.agregar_info_reclamo(pg_temp.o(5), 'x', '{}')), 'RECLAMO_CERRADO', 'ni se agrega');
select is(pg_temp.nueva(10), 'pagado', 'orden 10');
select is(pg_temp.entregar(10), 'entregado', 'entregada');
select is(pg_temp.reclamar(10), 'true', 'reclama justo antes del límite');
select is(pg_temp.confirmar(10), 'completada', 'y después se arregla');

-- Vendedor suspendido: no se libera solo; lo resuelve Remata.
select is(pg_temp.nueva(11, 4907), 'pagado', 'orden 11');
select is(pg_temp.entregar(11, 4907), 'entregado', 'entregada');
select is(pg_temp.nueva(12, 4907), 'pagado', 'orden 12');
select is(pg_temp.entregar(12, 4907), 'entregado', 'entregada');
select pg_temp.suspender(4907);
select is(pg_temp.resolver(11, 'pagar_vendedor'), 'SIN_CASO', 'dentro del plazo no hay caso');
select pg_temp.vencer_entrega(11);
select pg_temp.vencer_entrega(12);
select is(pg_temp.cron(), 0, 'suspendido: no libera');
select is(pg_temp.est(11), 'retenido:entregado:pagado', 'sigue retenido');
select pg_temp.como(4907);
select is(pg_temp.cod(public.marcar_entregado(pg_temp.o(11))), 'CUENTA_RESTRINGIDA', 'no actúa');
select is((select count(*)::int from public.cobros), 0, 'ni lee');
select pg_temp.como(4906);
select is((select count(*)::int from jsonb_array_elements(public.casos_remata()->'casos') c where c->>'tipo' = 'vendedor_suspendido'), 2, 'aparecen para resolver');
select is(pg_temp.resolver(11, 'devolver_comprador'), 'true', 'Remata decide');
select is(pg_temp.est(11), 'devuelto:cancelada:a_devolver', 'devuelto');
select pg_temp.suspender(4907, false);
select is(pg_temp.cron(), 0, 'rehabilitado: tampoco libera solo');
select is(pg_temp.est(12), 'retenido:entregado:pagado', 'sigue retenido');
select pg_temp.como(4906);
select is((select c->>'tipo' from jsonb_array_elements(public.casos_remata()->'casos') c where c->>'orden_id' = pg_temp.o(12)::text),
  'sin_respuesta', 'pasa a sin respuesta');
select is(pg_temp.resolver(12, 'pagar_vendedor'), 'true', 'Remata paga');
select is(pg_temp.est(12), 'por_pagar:completada:pagado', 'liberado');

-- Comprador suspendido.
select is(pg_temp.nueva(13), 'pagado', 'orden 13');
select pg_temp.como(4901);
select pg_temp.subir(4901,13,3001);
select is(pg_temp.entregar(13), 'entregado', 'entregada');
select pg_temp.con_foto(13, 3001);
select pg_temp.suspender(4902);
select is(pg_temp.confirmar(13), 'CUENTA_RESTRINGIDA', 'no confirma');
select pg_temp.como(4902);
select is(pg_temp.cod(public.abrir_reclamo(pg_temp.o(13), 'no_llego', 'x')), 'CUENTA_RESTRINGIDA', 'no reclama');
select throws_ok('select pg_temp.subir(4902,13,131)', '42501', null, 'no sube');
select pg_temp.suspender(4902, false);

-- Evidencia: quién sube, quién lee, y nadie la cambia.
select pg_temp.como(4905);
select throws_ok('select pg_temp.subir(4905,13,132)', '42501', null, 'un tercero no sube');
select pg_temp.como(4902);
select throws_ok('select pg_temp.subir(4901,13,133)', '42501', null, 'no a nombre de otra persona');
select throws_ok(format('insert into storage.objects(bucket_id,name) values (%L,%L)', 'evidencia-ordenes',
  pg_temp.uid(4902) || '/' || pg_temp.o(13) || '/a.jpg'), '42501', null, 'ni otra ruta');
select lives_ok('select pg_temp.subir(4902,13,n) from generate_series(3000,3039) n', 'hasta 40 por orden');
select throws_ok('select pg_temp.subir(4902,13,3040)', '42501', 'Llegaste al límite de fotos de esta orden.', 'y no más');
select ok((select count(*) from storage.objects where name = pg_temp.ruta(4901,7,720)) = 1, 'quien compra ve las del vendedor');
select pg_temp.como(4901);
select ok((select count(*) from storage.objects where name = pg_temp.ruta(4902,7,701)) = 1, 'quien vende ve las del reclamo');
select pg_temp.como(4906);
select ok((select count(*) from storage.objects where name = pg_temp.ruta(4902,7,701)) = 1, 'Remata también');
select pg_temp.como(4905);
select is((select count(*)::int from storage.objects where bucket_id = 'evidencia-ordenes'), 0, 'un tercero no ve nada');
select pg_temp.como(4902);
update storage.objects set name = name || 'x' where name = pg_temp.ruta(4902,7,701);
reset role;
select is((select count(*)::int from storage.objects where name = pg_temp.ruta(4902,7,701)), 1, 'no se renombra');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects'
  and policyname like 'evidencia%' and cmd in ('UPDATE','DELETE','ALL')), 0, 'sin políticas para editar o borrar');

-- Huérfanas: viejas y sin usar. La foto de una entrega anterior se conserva.
update storage.objects set created_at = now() - interval '25 hours' where name = pg_temp.ruta(4901,13,3001);
update storage.objects set created_at = now() - interval '25 hours' where name in (pg_temp.ruta(4902,13,3000), pg_temp.ruta(4902,7,701));
set local role service_role;
select is((select array_agg(h order by h) from public.evidencia_huerfana(1000) h where h like '%' || pg_temp.o(13) || '%' or h like '%' || pg_temp.o(7) || '%'),
  array[pg_temp.ruta(4902,7,798), pg_temp.ruta(4902,13,3000)], 'solo las que nadie usa');

-- Devolución del dinero.
set local role authenticated;
select pg_temp.como(4902);
select set_config('test.pago', (select id::text from public.pagos where orden_id = pg_temp.o(8)), true);
select is(pg_temp.cod(public.marcar_pago_devuelto(current_setting('test.pago')::uuid)), 'NO_AUTORIZADO', 'solo Remata');
select pg_temp.como(4906);
select is(pg_temp.cod(public.marcar_pago_devuelto(pg_temp.uid(4999))), 'PAGO_NO_ENCONTRADO', 'pago desconocido');
reset role;
update public.pagos set proveedor = 'otro' where id = current_setting('test.pago')::uuid;
set local role authenticated;
select is(pg_temp.cod(public.marcar_pago_devuelto(current_setting('test.pago')::uuid)), 'PROVEEDOR_NO_SOPORTADO', 'solo simulado');
reset role;
update public.pagos set proveedor = 'simulado' where id = current_setting('test.pago')::uuid;
set local role authenticated;
select is(pg_temp.cod(public.marcar_pago_devuelto(current_setting('test.pago')::uuid)), 'devuelto', 'devuelto');
select is(pg_temp.cod(public.marcar_pago_devuelto(current_setting('test.pago')::uuid)), 'devuelto', 'repetido');
reset role;
select is((select count(*)::int from moderacion.eventos where objetivo_tipo = 'pago'), 1, 'registrado una vez');
select set_config('test.pagado', (select id::text from public.pagos where orden_id = pg_temp.o(7)), true);
set local role authenticated;
select is(pg_temp.cod(public.marcar_pago_devuelto(current_setting('test.pagado')::uuid)), 'PAGO_NO_DEVOLVIBLE', 'solo lo que está a devolver');

-- Panel.
select is(pg_temp.nueva(14), 'pagado', 'orden 14');
select pg_temp.como(4901);
select pg_temp.subir(4901,14,140);
select is(pg_temp.entregar(14), 'entregado', 'entregada');
select pg_temp.con_foto(14, 140);
select is(pg_temp.reclamar(14), 'true', 'caso abierto');
select pg_temp.como(4906);
select is((select (c->>'motivo') || ':' || (c->>'neto') || ':' || jsonb_array_length(c->'fotos') || ':' || (c->>'foto_entrega' is not null)
    || ':' || (c->>'comprador_nombre') || ':' || (c->>'titulo')
  from jsonb_array_elements(public.casos_remata()->'casos') c where c->>'orden_id' = pg_temp.o(14)::text),
  'roto:93.00:1:true:Nombre Apellido:Producto 14', 'el caso trae lo necesario');
select is((select string_agg(c->>'origen', ',') from jsonb_array_elements(public.casos_remata()->'casos') c where c->>'tipo' = 'devolucion'),
  'resolucion', 'lo que falta devolver');
select ok(public.casos_remata()::text !~ '(contenido_qr|referencia|REMATA-SIMULADO|sim-)', 'sin datos del QR');
reset role;
create temp table esperado as select jsonb_build_object('ok', true,
  'qr_creados', (select count(*) from public.pagos), 'pagados', (select count(*) from public.pagos where pagado_en is not null),
  'pendientes', (select count(*) from public.pagos where estado = 'pendiente' and vence_en > now()),
  'vencidos', (select count(*) from public.pagos where estado = 'vencido'),
  'retenido', (select sum(monto) from public.cobros where estado in ('retenido','frenado')),
  'por_pagar', (select sum(monto) from public.cobros where estado = 'por_pagar'),
  'por_devolver', (select coalesce(sum(monto), 0) from public.pagos where estado = 'a_devolver')) as n;
grant select on esperado to authenticated;
set local role authenticated;
select is(public.numeros_remata(), (select n from esperado), 'números del día');
select pg_temp.como(4901);
select is(public.casos_remata()->>'codigo', 'NO_AUTORIZADO', 'los casos son de Remata');
select is(public.numeros_remata()->>'codigo', 'NO_AUTORIZADO', 'los números también');

-- Accesos.
select ok((select count(*) > 0 from public.cobros), 'el vendedor lee sus cobros');
select pg_temp.como(4906);
select ok((select count(*) > 0 from public.cobros), 'Remata los lee');
select ok((select count(*) > 0 from public.reclamos) and (select count(*) > 0 from public.entregas), 'y reclamos y entregas');
select pg_temp.como(4902);
select is((select count(*)::int from public.cobros), 0, 'quien compra no ve comisión ni neto');
select ok((select count(*) > 0 from public.reclamos) and (select count(*) > 0 from public.entregas), 'sí sus reclamos y entregas');
select pg_temp.como(4905);
select is((select count(*)::int from public.cobros) + (select count(*)::int from public.entregas)
  + (select count(*)::int from public.reclamos) + (select count(*)::int from public.reclamo_agregados)
  + (select count(*)::int from public.resoluciones), 0, 'un tercero no ve nada');
select throws_ok(format('insert into public.%I default values', t), '42501', null, 'no inserta en ' || t)
  from unnest(array['cobros','entregas','reclamos','reclamo_agregados','resoluciones']) t;
select throws_ok(format('delete from public.%I', t), '42501', null, 'no borra ' || t)
  from unnest(array['cobros','entregas','reclamos','reclamo_agregados','resoluciones']) t;
select throws_ok($$update public.cobros set estado='pagado'$$, '42501', null, 'no actualiza');
select throws_ok($$update public.entregas set libera_en=now()$$, '42501', null, 'ni plazos');
select throws_ok(f, '42501', null, 'función interna: ' || f) from unnest(array[
  'select moderacion.liberar_cobro(null)', 'select moderacion.crear_cobro(null)', 'select moderacion.tomar_cobro(null)',
  'select moderacion.usar_evidencia(null,null,0,1)', 'select * from moderacion.evidencias',
  'select public.evidencia_huerfana(1)']) f;
select hasnt_function('public', 'liberar_cobros_vencidos');
select pg_temp.como(null);
select is(public.confirmar_recepcion(pg_temp.o(13))->>'codigo', 'SIN_SESION', 'exige sesión');
set local role anon;
select throws_ok(f, '42501', null, 'anon: ' || f) from unnest(array[
  'select * from public.cobros', 'select * from public.entregas', 'select * from public.reclamos',
  'select public.marcar_entregado(null)', 'select public.confirmar_recepcion(null)',
  'select public.abrir_reclamo(null,null,null)', 'select public.agregar_info_reclamo(null,null,null)',
  'select public.responder_reclamo(null,null,null)', 'select public.resolver_caso(null,null,null)',
  'select public.marcar_pago_devuelto(null)', 'select public.casos_remata()', 'select public.numeros_remata()']) f;

-- Venta trabada: nadie coordina o nadie registra la entrega.
reset role;
create function pg_temp.antiguar(k int, t interval) returns void language sql security definer
as $$ update public.cobros set created_at = clock_timestamp() - t where orden_id = pg_temp.o(k) $$;
create function pg_temp.sin_coordinar(k int) returns void language sql security definer
as $$ update public.ordenes set estado = 'coordinando' where id = pg_temp.o(k) $$;
create function pg_temp.caso(k int) returns text language plpgsql as $$
begin
  perform pg_temp.como(4906);
  return (select c->>'tipo' from jsonb_array_elements(public.casos_remata()->'casos') c where c->>'orden_id' = pg_temp.o(k)::text);
end $$;
set local role authenticated;
select pg_temp.nueva(k) from generate_series(70, 74) k;
select pg_temp.sin_coordinar(k) from generate_series(70, 72) k;
select pg_temp.antiguar(70, interval '2 days 23 hours');
select is(pg_temp.reclamar(70, 'no_llego'), 'TODAVIA_NO', 'sin horario, antes de 3 días no reclama');
select pg_temp.antiguar(70, interval '3 days');
select is(pg_temp.reclamar(70, 'roto', '{}'), 'SIN_ENTREGA', 'a los 3 días sigue siendo solo que no llegó');
select is(pg_temp.reclamar(70, 'no_llego'), 'true', 'sin horario, a los 3 días reclama');
select is(pg_temp.est(70), 'frenado:coordinando:pagado', 'y queda frenado');
select is(pg_temp.resolver(70, 'devolver_comprador'), 'true', 'Remata devuelve');
select is(pg_temp.est(70), 'devuelto:cancelada:a_devolver', 'devuelta');
select pg_temp.antiguar(71, interval '13 days 23 hours');
select is(pg_temp.caso(71), null, 'antes de 14 días Remata no ve la venta trabada');
select is(pg_temp.resolver(71, 'devolver_comprador'), 'SIN_CASO', 'ni la resuelve');
select pg_temp.antiguar(71, interval '14 days');
select is(pg_temp.caso(71), 'sin_movimiento', 'a los 14 días la ve');
select is(pg_temp.resolver(71, 'pagar_vendedor'), 'true', 'y la resuelve');
select is(pg_temp.est(71), 'por_pagar:completada:pagado', 'para quien vende');
select pg_temp.antiguar(k, interval '8 days') from generate_series(73, 74) k;
select pg_temp.coordinar(73, clock_timestamp() + interval '2 days');
select is(pg_temp.caso(73), null, 'a los 8 días todavía no está trabada');
select is(pg_temp.resolver(73, 'devolver_comprador'), 'SIN_CASO', 'ni se resuelve');
select pg_temp.antiguar(73, interval '6 days 23 hours');
select is(pg_temp.reclamar(73, 'no_llego'), 'TODAVIA_NO', 'antes de 7 días ni se reclama');
select pg_temp.antiguar(73, interval '7 days');
select is(pg_temp.reclamar(73, 'no_llego'), 'true', 'a los 7 días sí, aunque haya horario por venir');
select pg_temp.coordinar(74, clock_timestamp() - interval '2 days');
select is(pg_temp.caso(74), null, 'que haya pasado el horario no alcanza');
select pg_temp.antiguar(74, interval '14 days');
select is(pg_temp.caso(74), 'sin_movimiento', 'a los 14 días nadie hizo nada');
select is(pg_temp.entregar(74), 'entregado', 'todavía se puede registrar la entrega');
select is(pg_temp.caso(74), null, 'y deja de estar trabada');
set local role authenticated;
select throws_ok('select moderacion.sin_movimiento(null)', '42501', null, 'función interna: sin_movimiento');

-- Volver a publicar lo devuelto (70 devuelta, 71 pagada a quien vende).
create function pg_temp.republicar(k int, n int default 4901) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.republicar_devuelto(pg_temp.o(k)));
end $$;
reset role;
create function pg_temp.copia(k int) returns uuid language sql security definer
as $$ select republicado_id from public.cobros where orden_id = pg_temp.o(k) $$;
create function pg_temp.pausar(k int, si boolean) returns void language plpgsql security definer as $$
begin
  if si then insert into moderacion.pausas(subasta_id, producto_id) values (pg_temp.uid(5200+k), pg_temp.uid(5100+k));
  else delete from moderacion.pausas where producto_id = pg_temp.uid(5100+k); end if;
end $$;
update public.productos set fotos = '["https://x.invalid/a.jpg"]' where id = pg_temp.uid(5170);
set local role authenticated;
select is(pg_temp.republicar(71), 'VENTA_NO_DEVUELTA', 'una venta cobrada no se republica');
select is(pg_temp.republicar(72), 'VENTA_NO_DEVUELTA', 'ni una retenida');
select is(pg_temp.republicar(70, 4902), 'ORDEN_NO_ENCONTRADA', 'solo quien vende');
select is(pg_temp.republicar(70, null), 'SIN_SESION', 'con sesión');
select pg_temp.suspender(4901);
select is(pg_temp.republicar(70), 'CUENTA_RESTRINGIDA', 'con la cuenta habilitada');
select pg_temp.suspender(4901, false);
select pg_temp.pausar(70, true);
select is(pg_temp.republicar(70), 'PRODUCTO_NO_DISPONIBLE', 'lo que Remata retiró no vuelve');
select pg_temp.pausar(70, false);
select is(pg_temp.copia(70), null, 'nada de eso crea una copia');
select is(pg_temp.republicar(70), 'true', 'el devuelto sí');
select is(public.republicar_devuelto(pg_temp.o(70))->>'producto_id', pg_temp.copia(70)::text, 'repetido da la misma copia');
reset role;
select is((select count(*)::int from public.productos where titulo = 'Producto 70'), 2, 'una sola copia');
select results_eq($$select estado::text, titulo, descripcion, precio_base, fotos, vendedor_id from public.productos where id = pg_temp.copia(70)$$,
  $$select 'borrador', titulo, descripcion, precio_base, fotos, vendedor_id from public.productos where id = pg_temp.uid(5170)$$, 'sin publicar, con los mismos datos');
select is(pg_temp.est(70), 'devuelto:cancelada:a_devolver', 'la venta anterior no cambia');
select is((select estado::text from public.subastas where id = pg_temp.uid(5270)), 'finalizada', 'ni su subasta');
-- Para subastarla hace falta una foto propia.
insert into storage.objects(bucket_id, name)
values ('fotos-productos', pg_temp.uid(4901) || '/bbbbbbbb-0000-0000-0000-000000000001.jpg');
update public.productos set fotos = jsonb_build_array('https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/'
  || pg_temp.uid(4901) || '/bbbbbbbb-0000-0000-0000-000000000001.jpg') where id = pg_temp.copia(70);
set local role authenticated;
select is(public.publicar_borrador(pg_temp.copia(70), 'Producto 70', 'Descripción nueva.', 'otros', 'otros-otros', 'buen_estado', 60, 10, '1d')->>'ok',
  'true', 'y se puede subastar otra vez');
set local role anon;
select throws_ok('select public.republicar_devuelto(null)', '42501', null, 'anónimo no');

reset role;
select is((select count(*)::int from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
  and tablename in ('cobros','entregas','reclamos','reclamo_agregados','resoluciones')), 5, 'realtime');

select * from finish();
rollback;
