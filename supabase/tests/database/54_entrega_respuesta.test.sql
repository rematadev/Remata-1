-- La respuesta: "entregado" sin foto, "Sí", "Todavía no", sin respuesta, casos de Remata y fin de la liberación automática.
-- Los horarios se arman a mano, relativos al reloj: no dependen de la instalación ni de la hora del día.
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
create function pg_temp.ruta(n int, k int, f int) returns text language sql
as $$ select pg_temp.uid(n) || '/' || pg_temp.o(k) || '/' || pg_temp.uid(6000 + f) || '.jpg' $$;
create function pg_temp.subir(n int, k int, f int) returns void language sql
as $$ insert into storage.objects(bucket_id, name, owner_id) values ('evidencia-ordenes', pg_temp.ruta(n,k,f), pg_temp.uid(n)::text) $$;

-- Orden k pagada con el flujo real: queda en pago_confirmado y el cobro retenido.
create function pg_temp.nueva(k int, vendedor int default 6401) returns void language plpgsql as $$
declare x jsonb;
begin
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(5500+k), pg_temp.uid(vendedor), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
  values (pg_temp.uid(5700+k), pg_temp.uid(5500+k), pg_temp.uid(vendedor), 'finalizada', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 day');
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
  values (pg_temp.o(k), pg_temp.uid(5700+k), pg_temp.uid(5500+k), pg_temp.uid(vendedor), pg_temp.uid(6402), 100, 7, 'pago_pendiente');
  perform pg_temp.como(6402);
  x := public.crear_pago_orden(pg_temp.o(k));
  perform public.simular_pago((x->>'pago_id')::uuid);
end $$;
-- Punto elegido, con una hora de franja que empieza en "ahora + delta".
create function pg_temp.agendar(k int, delta interval) returns void language sql as $$
  insert into public.coordinacion_entrega as c (orden_id, forma, horario, horario_fin, lugar, propuesto_por,
    confirmado_comprador_en, confirmado_vendedor_en)
  select pg_temp.o(k), 'punto', t, t + interval '1 hour', 'Plaza principal', pg_temp.uid(6402), now(), now()
    from (select clock_timestamp() + delta as t) x
  on conflict (orden_id) do update set horario = excluded.horario, horario_fin = excluded.horario_fin;
$$;
create function pg_temp.coordinar(k int) returns void language sql as $$
  insert into public.coordinacion_entrega(orden_id, forma, propuesto_por) values (pg_temp.o(k), 'coordinar', pg_temp.uid(6402));
$$;
-- Pagada y con un punto que ya terminó, salvo que se pida otra cosa.
create function pg_temp.elegida(k int, delta interval default '-2 hours', vendedor int default 6401) returns void
language plpgsql as $$
begin
  perform pg_temp.nueva(k, vendedor);
  perform pg_temp.agendar(k, delta);
end $$;

create function pg_temp.marcar(k int, n int default 6401) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.marcar_entregado(pg_temp.o(k)));
end $$;
create function pg_temp.si(k int, n int default 6402) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.confirmar_recepcion(pg_temp.o(k)));
end $$;
create function pg_temp.no(k int, n int default 6402) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.informar_no_llego(pg_temp.o(k)));
end $$;
create function pg_temp.reclamar(k int, motivo text, f int default null, texto text default 'Llegó mal.') returns text
language plpgsql as $$
declare rutas text[] := '{}';
begin
  perform pg_temp.como(6402);
  if f is not null then
    perform pg_temp.subir(6402,k,f);
    rutas := array[pg_temp.ruta(6402,k,f)];
  end if;
  return pg_temp.cod(public.abrir_reclamo(pg_temp.o(k), motivo, texto, rutas));
end $$;
create function pg_temp.resolver(k int, decision text, n int default 6406) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.resolver_caso(pg_temp.o(k), decision, 'Revisado.'));
end $$;
create function pg_temp.datos_caso(k int) returns jsonb language plpgsql as $$
begin
  perform pg_temp.como(6406);
  return (select c from jsonb_array_elements(public.casos_remata()->'casos') c
           where c->>'orden_id' = pg_temp.o(k)::text and c->>'tipo' <> 'devolucion');
end $$;
create function pg_temp.caso(k int) returns text language sql as $$ select pg_temp.datos_caso(k)->>'tipo' $$;

-- cobro:orden
create function pg_temp.est(k int) returns text language sql as $$
  select c.estado::text || ':' || o.estado from public.ordenes o join public.cobros c on c.orden_id = o.id where o.id = pg_temp.o(k) $$;
create function pg_temp.entrega(k int) returns text language sql as $$
  select coalesce((select case when foto_path is null then 'sin_foto' else 'con_foto' end
    from public.entregas where orden_id = pg_temp.o(k)), '-') $$;
create function pg_temp.reclamo(k int) returns text language sql as $$
  select coalesce((select motivo || ':' || estado || ':' || coalesce(texto, '-') from public.reclamos where orden_id = pg_temp.o(k)), '-') $$;
create function pg_temp.vencer(k int, hace interval default '1 second') returns void language sql
as $$ update public.entregas set libera_en = clock_timestamp() - hace where orden_id = pg_temp.o(k) $$;
create function pg_temp.pagada_hace(k int, t interval) returns void language sql
as $$ update public.cobros set created_at = clock_timestamp() - t where orden_id = pg_temp.o(k) $$;
create function pg_temp.suspender(n int, si boolean default true) returns void language plpgsql as $$
begin
  if si then insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(n), 'en_revision');
  else delete from moderacion.cuentas where usuario_id = pg_temp.uid(n); end if;
end $$;
create function pg_temp.tareas() returns void language plpgsql as $$
declare v_comando text;
begin
  for v_comando in select command from cron.job loop execute v_comando; end loop;
end $$;

-- 6401 y 6407 venden, 6402 compra, 6405 tercero, 6406 administra
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(6401,6407) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7640' || n, 'Nombre Apellido' from generate_series(6401,6407) n;
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(6406));
update moderacion.pagos_config set proveedor = 'simulado';

-- ── Estructura y permisos ───────────────────────────────────────────────────
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'), f)
  from unnest(array['public.marcar_entregado(uuid)', 'public.informar_no_llego(uuid)',
    'public.confirmar_recepcion(uuid)', 'public.abrir_reclamo(uuid,text,text,text[])', 'public.resolver_caso(uuid,text,text)',
    'public.casos_remata()']) f;
select ok(not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute'),
    p.proname || ' interna')
  from pg_proc p where p.pronamespace = 'moderacion'::regnamespace
   and p.proname in ('entregar', 'frenar_cobro', 'plazo_no_llego', 'tipo_caso', 'sin_movimiento', 'liberar_cobro');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'moderacion'::regnamespace
   and p.proname in ('entregar', 'frenar_cobro', 'plazo_no_llego', 'tipo_caso')), 4, 'las internas existen');
select col_is_null('public', 'entregas', 'foto_path', 'la foto puede faltar');

-- Nada libera por tiempo.
select hasnt_function('public', 'liberar_cobros_vencidos');
select is((select count(*)::int from cron.job where jobname = 'liberar-cobros-vencidos' or command ilike '%liberar_cobro%'), 0,
  'sin tarea que libere');
select is((select string_agg(n.nspname || '.' || p.proname, ',' order by n.nspname || '.' || p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where p.prosrc like '%moderacion.liberar_cobro(%'), 'public.confirmar_recepcion,public.resolver_caso',
  'solo el "Sí" y Remata liberan');

-- ── Entregado sin foto ──────────────────────────────────────────────────────
select pg_temp.nueva(1);
select pg_temp.agendar(1, '10 minutes');
select is(pg_temp.marcar(1, 6402), 'ORDEN_NO_ENCONTRADA', 'quien compra no marca');
select is(pg_temp.marcar(1, 6405), 'ORDEN_NO_ENCONTRADA', 'ni un tercero');
select is(pg_temp.marcar(1, null), 'SIN_SESION', 'sin sesión');
select pg_temp.suspender(6401);
select is(pg_temp.marcar(1), 'CUENTA_RESTRINGIDA', 'suspendido no marca');
select pg_temp.suspender(6401, false);
select is(pg_temp.est(1) || ' ' || pg_temp.entrega(1), 'retenido:pago_confirmado -', 'nada cambió');
select is(pg_temp.marcar(1), 'entregado', 'se marca antes del horario, sin foto');
select is(pg_temp.est(1), 'retenido:entregado', 'plata retenida');
select is(pg_temp.entrega(1), 'sin_foto', 'sin foto');
select is((select libera_en - registrada_en from public.entregas where orden_id = pg_temp.o(1)), interval '24 hours', '24 horas para responder');
select set_config('test.libera', (select libera_en::text from public.entregas where orden_id = pg_temp.o(1)), true);
select is(pg_temp.marcar(1), 'entregado', 'repetir responde igual');
select is((select libera_en::text from public.entregas where orden_id = pg_temp.o(1)), current_setting('test.libera'), 'sin reiniciar el plazo');

select pg_temp.nueva(4);
select is(pg_temp.marcar(4), 'entregado', 'sin haber elegido');
select pg_temp.nueva(5);
update public.ordenes set estado = 'cancelada' where id = pg_temp.o(5);
select is(pg_temp.marcar(5), 'ORDEN_NO_ENTREGABLE', 'cancelada no');

select pg_temp.elegida(6);
select is(pg_temp.no(6), 'true', 'todavía no');
select is(pg_temp.marcar(6), 'RECLAMO_ABIERTO', 'con reclamo no se marca');
select is(pg_temp.est(6) || ' ' || pg_temp.entrega(6), 'frenado:pago_confirmado -', 'sin efectos');

-- ── "Sí, me llegó" ──────────────────────────────────────────────────────────
select pg_temp.elegida(10);
select is(pg_temp.si(10, 6401), 'ORDEN_NO_ENCONTRADA', 'el vendedor no confirma');
select is(pg_temp.si(10, 6405), 'ORDEN_NO_ENCONTRADA', 'ni un tercero');
select is(pg_temp.si(10), 'completada', 'pasado el horario vale sin entrega marcada');
select is(pg_temp.est(10), 'por_pagar:completada', 'liberado');
select is(pg_temp.si(10), 'completada', 'repetir');
select is(pg_temp.marcar(10), 'COBRO_CERRADO', 'ya no se marca');
select is(pg_temp.no(10), 'COBRO_CERRADO', 'ni "todavía no"');
select is(pg_temp.resolver(10, 'devolver_comprador'), 'CASO_CERRADO', 'Remata llega tarde');
select is(pg_temp.est(10), 'por_pagar:completada', 'gana la primera');

select pg_temp.nueva(11);
select pg_temp.agendar(11, '1 minute');
select is(pg_temp.si(11), 'SIN_ENTREGA', 'antes de la franja');
select pg_temp.agendar(11, '-1 second');
select is(pg_temp.si(11), 'completada', 'desde que empieza');
select pg_temp.nueva(12);
select pg_temp.coordinar(12);
select is(pg_temp.si(12), 'completada', 'coordinando, apenas lo eligió');
select pg_temp.nueva(13);
select is(pg_temp.si(13), 'SIN_ENTREGA', 'sin elegir no');
select is(pg_temp.est(13), 'retenido:pago_confirmado', 'retenido');

select pg_temp.elegida(14, '30 minutes');
select pg_temp.pagada_hace(14, '7 days');
select is(pg_temp.no(14), 'true', '7 días con horario por venir');
select is(pg_temp.si(14), 'completada', 'y después llegó');
select is(pg_temp.est(14) || ' ' || pg_temp.reclamo(14), 'por_pagar:completada no_llego:cerrado_comprador:-', 'todo cerrado');

select pg_temp.elegida(15);
select pg_temp.marcar(15);
select pg_temp.vencer(15, '30 days');
select is(pg_temp.si(15), 'completada', 'vale después de las 24 horas');

-- ── "Todavía no" ────────────────────────────────────────────────────────────
select pg_temp.elegida(20);
select pg_temp.marcar(20);
select is(pg_temp.no(20, 6401), 'ORDEN_NO_ENCONTRADA', 'el vendedor no');
select is(pg_temp.no(20, 6405), 'ORDEN_NO_ENCONTRADA', 'ni un tercero');
select is(pg_temp.no(20, null), 'SIN_SESION', 'sin sesión');
select pg_temp.vencer(20, '30 days');
select is(pg_temp.no(20), 'true', 'con entrega marcada, en cualquier momento');
select is(pg_temp.est(20), 'frenado:entregado', 'plata frenada');
select is(pg_temp.reclamo(20), 'no_llego:abierto:-', 'sin texto ni fotos');
select is((select array[vendedor_vence_en - created_at, remata_vence_en - created_at] from public.reclamos where orden_id = pg_temp.o(20)),
  array[interval '24 hours', interval '48 hours'], 'plazos de siempre');
select set_config('test.vence', (select vendedor_vence_en::text from public.reclamos where orden_id = pg_temp.o(20)), true);
select pg_temp.como(6402);
select is(public.informar_no_llego(pg_temp.o(20))->>'vendedor_vence_en' is not null, true, 'repetir responde ok');
select is((select vendedor_vence_en::text from public.reclamos where orden_id = pg_temp.o(20)), current_setting('test.vence'), 'sin reiniciar');
select is(pg_temp.reclamar(20, 'roto', 201), 'RECLAMO_YA_EXISTE', 'uno por orden');
select throws_ok($$update public.reclamos set motivo = 'roto' where orden_id = pg_temp.o(20)$$, '23514', null, 'solo no_llego va sin texto');

select pg_temp.elegida(21, '1 minute');
select is(pg_temp.no(21), 'TODAVIA_NO', 'antes de que termine la franja');
select is(pg_temp.reclamar(21, 'no_llego'), 'TODAVIA_NO', 'la web actual, igual');
select is(pg_temp.est(21) || ' ' || pg_temp.reclamo(21), 'retenido:pago_confirmado -', 'sin efectos');
select pg_temp.agendar(21, '-30 minutes');
select is(pg_temp.no(21), 'TODAVIA_NO', 'empezada pero sin terminar');
select pg_temp.agendar(21, '-61 minutes');
select is(pg_temp.no(21), 'true', 'terminada');

select pg_temp.nueva(22);
select pg_temp.pagada_hace(22, '2 days 23 hours');
select is(pg_temp.no(22), 'TODAVIA_NO', 'sin horario, antes de 3 días');
select pg_temp.pagada_hace(22, '3 days');
select is(pg_temp.no(22), 'true', 'a los 3 días');

select pg_temp.nueva(23);
select pg_temp.agendar(23, '2 days');
select pg_temp.pagada_hace(23, '6 days 23 hours');
select is(pg_temp.no(23), 'TODAVIA_NO', 'con horario por venir, antes de 7 días');
select is(pg_temp.reclamar(23, 'no_llego'), 'TODAVIA_NO', 'la web actual, igual');
select pg_temp.pagada_hace(23, '7 days');
select is(pg_temp.reclamar(23, 'no_llego', null, '  '), 'TEXTO_INVALIDO', 'la web actual sigue pidiendo texto');
select is(pg_temp.reclamar(23, 'no_llego'), 'true', 'a los 7 días');

-- ── "Llegó con un problema" ─────────────────────────────────────────────────
select pg_temp.elegida(25);
select is(pg_temp.reclamar(25, 'roto'), 'SIN_ENTREGA', 'exige entrega registrada');
select throws_ok('select pg_temp.subir(6402,25,250)', '42501', null, 'ni sube antes');
select pg_temp.marcar(25);
select pg_temp.vencer(25, '30 days');
select is(pg_temp.reclamar(25, 'roto', null, '  '), 'TEXTO_INVALIDO', 'con texto');
select is(pg_temp.reclamar(25, 'falta_algo'), 'FOTO_INVALIDA', 'con foto');
select is(pg_temp.reclamar(25, 'roto', 251), 'true', 'pasadas las 24 horas, sube y reclama');
select is(pg_temp.est(25), 'frenado:entregado', 'frenado');
select pg_temp.elegida(26);
select pg_temp.si(26);
select throws_ok('select pg_temp.subir(6402,26,260)', '42501', null, 'con la plata liberada no sube');
select is(pg_temp.reclamar(26, 'roto'), 'COBRO_CERRADO', 'ni reclama');

-- ── Sin respuesta ───────────────────────────────────────────────────────────
select pg_temp.elegida(30);
select pg_temp.marcar(30);
select pg_temp.vencer(30, '-1 minute');
select is(pg_temp.caso(30), null, 'dentro de las 24 horas no hay caso');
select is(pg_temp.resolver(30, 'pagar_vendedor'), 'SIN_CASO', 'ni se resuelve');
select pg_temp.vencer(30);
select is(pg_temp.caso(30), 'sin_respuesta', 'a las 24 horas lo ve Remata');
select is(pg_temp.datos_caso(30)->'foto_entrega', 'null'::jsonb, 'sin foto de entrega');
select is(pg_temp.est(30), 'retenido:entregado', 'nada se liberó');
select is(pg_temp.resolver(30, 'pagar_vendedor', 6401), 'NO_AUTORIZADO', 'el vendedor no resuelve');
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(6401));
select is(pg_temp.resolver(30, 'pagar_vendedor', 6401), 'NO_AUTORIZADO', 'aunque administre');
delete from moderacion.administradores where usuario_id = pg_temp.uid(6401);
select is(pg_temp.si(30, 6401), 'ORDEN_NO_ENCONTRADA', 'ni confirma por el comprador');
select pg_temp.como(6401);
set local role authenticated;
select throws_ok($$update public.cobros set estado = 'por_pagar'$$, '42501', null, 'ni escribe el cobro');
select throws_ok('select moderacion.liberar_cobro(pg_temp.o(30))', '42501', null, 'ni llama a la salida');
reset role;
select is(pg_temp.est(30), 'retenido:entregado', 'sigue retenido');
select is(pg_temp.resolver(30, 'devolver_comprador'), 'true', 'Remata devuelve');
select is(pg_temp.si(30), 'COBRO_CERRADO', 'el "Sí" llega tarde');
select is(pg_temp.no(30), 'COBRO_CERRADO', 'y el "todavía no"');
select is(pg_temp.est(30), 'devuelto:cancelada', 'gana la primera');

select pg_temp.elegida(31);
select pg_temp.marcar(31);
select pg_temp.suspender(6402);
select is(pg_temp.si(31), 'CUENTA_RESTRINGIDA', 'comprador restringido no responde');
select is(pg_temp.no(31), 'CUENTA_RESTRINGIDA', 'ni "todavía no"');
select pg_temp.vencer(31);
select is(pg_temp.caso(31), 'sin_respuesta', 'el caso llega igual');
select is(pg_temp.resolver(31, 'pagar_vendedor'), 'true', 'y se resuelve');
select pg_temp.suspender(6402, false);

-- Una entrega registrada antes de la migración: su plazo vence y pasa a Remata.
select pg_temp.nueva(32);
insert into public.entregas(orden_id, foto_path, registrada_en, libera_en)
values (pg_temp.o(32), 'vieja.jpg', now() - interval '3 days', now() - interval '2 days');
update public.ordenes set estado = 'entregado' where id = pg_temp.o(32);
select pg_temp.tareas();
select is(pg_temp.est(32), 'retenido:entregado', 'ya no se libera sola');
select is(pg_temp.caso(32), 'sin_respuesta', 'la ve Remata');
select is(pg_temp.datos_caso(32)->>'foto_entrega', 'vieja.jpg', 'con su foto');
select is(pg_temp.marcar(32), 'entregado', 'marcar lo ya registrado responde igual');
select is(pg_temp.entrega(32), 'con_foto', 'sin tocar la foto');

-- Prioridad: reclamo, suspendido, sin respuesta.
select pg_temp.elegida(33, '-2 hours', 6407);
select pg_temp.marcar(33, 6407);
select pg_temp.vencer(33);
select pg_temp.suspender(6407);
select is(pg_temp.caso(33), 'vendedor_suspendido', 'suspendido antes que sin respuesta');
select pg_temp.no(33);
select is(pg_temp.caso(33), 'reclamo', 'el reclamo primero');
select is(pg_temp.datos_caso(33)->'texto', 'null'::jsonb, 'reclamo sin texto');
select pg_temp.como(6406);
select is((select count(*)::int from jsonb_array_elements(public.casos_remata()->'casos') c where c->>'orden_id' = pg_temp.o(33)::text),
  1, 'un caso por orden');
select pg_temp.suspender(6407, false);

-- ── Venta trabada ───────────────────────────────────────────────────────────
select pg_temp.elegida(50, '2 days');
select pg_temp.pagada_hace(50, '13 days 23 hours');
select is(pg_temp.caso(50), null, 'antes de 14 días');
select pg_temp.pagada_hace(50, '14 days');
select is(pg_temp.caso(50), 'sin_movimiento', 'a los 14 días aunque haya horario');
select is(pg_temp.resolver(50, 'devolver_comprador'), 'true', 'y se resuelve');
select is(pg_temp.est(50), 'devuelto:cancelada', 'devuelta');

select pg_temp.nueva(51);
select pg_temp.pagada_hace(51, '14 days');
select is(pg_temp.resolver(51, 'pagar_vendedor'), 'true', 'Remata paga sin elección');
select is(pg_temp.est(51), 'por_pagar:completada', 'pagada');

-- ── Pasa mucho tiempo ───────────────────────────────────────────────────────
select pg_temp.elegida(60);
select pg_temp.marcar(60);
select pg_temp.elegida(61, '-400 days');
select pg_temp.vencer(60, '400 days');
select pg_temp.pagada_hace(k, '401 days') from unnest(array[60,61]) k;
select set_config('test.liberados', (select count(*)::text from public.cobros where estado in ('por_pagar','pagado')), true);
select pg_temp.tareas();
select is((select count(*)::text from public.cobros where estado in ('por_pagar','pagado')), current_setting('test.liberados'),
  'ninguna tarea libera');
select is(pg_temp.est(60) || ' ' || pg_temp.est(61), 'retenido:entregado retenido:pago_confirmado', 'siguen retenidos');
select is(pg_temp.caso(60) || ' ' || pg_temp.caso(61), 'sin_respuesta sin_movimiento', 'y esperan a Remata');

select * from finish();
rollback;
