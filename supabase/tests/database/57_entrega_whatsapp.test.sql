-- Puntos de entrega, elección, "Sí" y "Todavía no", WhatsApp y avisos.
-- Las fechas se prueban con la hora inyectada; lo demás, relativo al reloj.
begin;
select no_plan();

delete from moderacion.avisos_telefono;

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.o(k int) returns uuid language sql as $$ select pg_temp.uid(8300 + k) $$;
create function pg_temp.cod(x jsonb) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'estado', x->>'ok') $$;

-- Subasta ganada, todavía sin elegir ni pagar.
create function pg_temp.ganada(k int, vendedor int default 8001) returns void language plpgsql as $$
begin
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(8500+k), pg_temp.uid(vendedor), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
  values (pg_temp.uid(8700+k), pg_temp.uid(8500+k), pg_temp.uid(vendedor), 'finalizada', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 day');
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
  values (pg_temp.o(k), pg_temp.uid(8700+k), pg_temp.uid(8500+k), pg_temp.uid(vendedor), pg_temp.uid(8002), 100, 7, 'pendiente_coordinacion');
end $$;
create function pg_temp.pagar(k int) returns text language plpgsql as $$
declare x jsonb;
begin
  perform pg_temp.como(8002);
  x := public.crear_pago_orden(pg_temp.o(k));
  if x->>'pago_id' is null then return x->>'codigo'; end if;
  return pg_temp.cod(public.simular_pago((x->>'pago_id')::uuid));
end $$;
create function pg_temp.nueva(k int, vendedor int default 8001) returns void language plpgsql as $$
begin
  perform pg_temp.ganada(k, vendedor);
  perform pg_temp.pagar(k);
end $$;

create function pg_temp.opcion(k int, n int default 1) returns jsonb language plpgsql as $$
begin
  perform pg_temp.como(8002);
  return public.entregas_disponibles(pg_temp.o(k))->'entregas'->(n - 1);
end $$;
create function pg_temp.elegir(k int, n int default 1, quien int default 8002) returns text language plpgsql as $$
declare x jsonb := pg_temp.opcion(k, n);
begin
  perform pg_temp.como(quien);
  return pg_temp.cod(public.elegir_entrega(pg_temp.o(k), 'punto', (x->>'punto_id')::uuid, (x->>'inicio')::timestamptz));
end $$;
create function pg_temp.coordinar(k int, quien int default 8002) returns text language plpgsql as $$
begin
  perform pg_temp.como(quien);
  return pg_temp.cod(public.elegir_entrega(pg_temp.o(k), 'coordinar'));
end $$;
-- Mueve la franja elegida a "ahora + delta", una hora de largo.
create function pg_temp.mover(k int, delta interval) returns void language sql as $$
  update public.coordinacion_entrega set horario = clock_timestamp() + delta,
    horario_fin = clock_timestamp() + delta + interval '1 hour' where orden_id = pg_temp.o(k) $$;
create function pg_temp.marcar(k int, n int default 8001) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.marcar_entregado(pg_temp.o(k)));
end $$;
create function pg_temp.si(k int, n int default 8002) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.confirmar_recepcion(pg_temp.o(k)));
end $$;
create function pg_temp.no(k int) returns text language plpgsql as $$
begin
  perform pg_temp.como(8002);
  return pg_temp.cod(public.informar_no_llego(pg_temp.o(k)));
end $$;
create function pg_temp.pagada_hace(k int, t interval) returns void language sql
as $$ update public.cobros set created_at = clock_timestamp() - t where orden_id = pg_temp.o(k) $$;
create function pg_temp.disponible(k int, n int default 8002) returns text language plpgsql as $$
declare x jsonb;
begin
  perform pg_temp.como(n);
  x := public.entregas_disponibles(pg_temp.o(k));
  return coalesce(x->>'codigo', (x->>'habilitada') || ':' || jsonb_array_length(x->'entregas'));
end $$;
create function pg_temp.contacto(k int, n int) returns text language plpgsql as $$
declare x jsonb;
begin
  perform pg_temp.como(n);
  x := public.contacto_orden(pg_temp.o(k));
  return coalesce(x->>'codigo', x->>'telefono');
end $$;
create function pg_temp.guardar(p jsonb, n int default 8001) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.guardar_puntos_entrega(p));
end $$;
create function pg_temp.punto(dia int, desde int, hasta int, lugar text default 'Plaza principal') returns jsonb language sql
as $$ select jsonb_build_object('dia', dia, 'desde', desde, 'hasta', hasta, 'lugar', lugar) $$;
create function pg_temp.semana() returns jsonb language sql
as $$ select jsonb_agg(pg_temp.punto(d, 0, 24)) from generate_series(1,7) d $$;
create function pg_temp.suspender(n int, si boolean default true) returns void language plpgsql as $$
begin
  if si then insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(n), 'en_revision');
  else delete from moderacion.cuentas where usuario_id = pg_temp.uid(n); end if;
end $$;
create function pg_temp.coord(k int) returns text language sql as $$
  select concat_ws('|', forma, coalesce(lugar, '-'), case when horario is null then '-' else 'h' end, revision)
    from public.coordinacion_entrega where orden_id = pg_temp.o(k) $$;
create function pg_temp.estado(k int) returns text language sql
as $$ select estado::text from public.ordenes where id = pg_temp.o(k) $$;

-- 8001 y 8004 venden, 8002 compra, 8003 tercero, 8006 administra
insert into auth.users(id, phone, phone_confirmed_at) values
  (pg_temp.uid(8001), '59170008001', now()), (pg_temp.uid(8002), '70008002', now()),
  (pg_temp.uid(8003), '59170008003', now()), (pg_temp.uid(8004), '59170008004', null),
  (pg_temp.uid(8006), '59170008006', now());
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7111' || n, 'Nombre Apellido' from unnest(array[8001,8002,8003,8004,8006]) n;
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(8006));
update moderacion.pagos_config set proveedor = 'simulado';

-- ── Permisos y retiro ───────────────────────────────────────────────────────
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'), f)
  from unnest(array['public.guardar_puntos_entrega(jsonb)', 'public.entregas_disponibles(uuid)',
    'public.elegir_entrega(uuid,text,uuid,timestamptz)', 'public.contacto_orden(uuid)']) f;
select ok(not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute'),
    p.proname || ' interna')
  from pg_proc p where p.pronamespace = 'moderacion'::regnamespace
   and p.proname in ('entrega_habilitada', 'entregas_libres', 'entrega_pendiente', 'recordar_entregas');
select ok(has_table_privilege(r, 'public.puntos_entrega', 'select'), r || ' lee los puntos') from unnest(array['anon','authenticated']) r;
select ok(not has_table_privilege(r, 'public.puntos_entrega', p), r || ' sin ' || p)
  from unnest(array['anon','authenticated']) r, unnest(array['insert','update','delete']) p;
select hasnt_table('public', t, t || ' ya no está') from unnest(array['envios','envios_config','envios_franjas']) t;
select hasnt_column('public', 'ordenes', 'envio_gratis', 'sin envío gratis');
select hasnt_column('public', 'coordinacion_entrega', 'paga_envio', 'sin quién paga');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public','moderacion')
     and p.prosrc ~* '(\menvios\M|envios_config|envios_franjas|envios_inicio|envio_gratis|paga_envio|estado_envio|informar_envio|cerrar_envio|tomar_envio|liberar_horario|avanzar_envio|horarios_libres)'),
  0, 'ninguna función nombra lo retirado');
select is((select string_agg(jobname, ',' order by jobname) from cron.job where jobname in ('avanzar-envios','recordar-entregas')),
  'recordar-entregas', 'solo la tarea del recordatorio');
select ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'coordinacion_entrega'),
  'coordinación en tiempo real');
select is((select string_agg(n.nspname || '.' || p.proname, ',' order by n.nspname || '.' || p.proname) from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace where p.prosrc like '%moderacion.liberar_cobro(%'),
  'public.confirmar_recepcion,public.resolver_caso', 'solo el "Sí" y Remata liberan');

-- ── Guardar puntos ──────────────────────────────────────────────────────────
select is(pg_temp.guardar(pg_temp.semana(), null), 'SIN_SESION', 'sin sesión');
select pg_temp.suspender(8001);
select is(pg_temp.guardar(pg_temp.semana()), 'CUENTA_RESTRINGIDA', 'restringido no guarda');
select pg_temp.suspender(8001, false);
select is(pg_temp.guardar(jsonb_build_array(p)), 'PUNTOS_INVALIDOS', 'inválido ' || p::text) from unnest(array[
  pg_temp.punto(0,9,10), pg_temp.punto(8,9,10), pg_temp.punto(1,-1,10), pg_temp.punto(1,24,24), pg_temp.punto(1,0,0),
  pg_temp.punto(1,9,25), pg_temp.punto(1,10,10), pg_temp.punto(1,11,10),
  pg_temp.punto(1,9,10) || '{"desde":9.5}', pg_temp.punto(1,9,10) || '{"dia":"1"}', '{}'::jsonb, '1'::jsonb]) p;
select is(pg_temp.guardar(null), 'PUNTOS_INVALIDOS', 'null');
select is(pg_temp.guardar('{}'), 'PUNTOS_INVALIDOS', 'no es lista');
select is(pg_temp.guardar((select jsonb_agg(pg_temp.punto(1, h, h + 1)) from generate_series(0,14) h)), 'PUNTOS_INVALIDOS', '15 no');
select is(pg_temp.guardar((select jsonb_agg(pg_temp.punto(1, h, h + 1)) from generate_series(0,13) h)), 'true', '14 sí');
select is(pg_temp.guardar(jsonb_build_array(pg_temp.punto(1,9,10, l))), 'LUGAR_INVALIDO', 'lugar: ' || coalesce(l, 'null'))
  from unnest(array['abcd', '   abcd   ', repeat('a', 121), null]) l;
select is(pg_temp.guardar(jsonb_build_array(pg_temp.punto(1,9,10,'Plaza'), pg_temp.punto(1,9,10,'  Plaza  '))),
  'PUNTOS_REPETIDOS', 'repetido aun con espacios');
select is((select count(*)::int from public.puntos_entrega where vendedor_id = pg_temp.uid(8001)), 14, 'un error no borra nada');
select is(pg_temp.guardar(jsonb_build_array(pg_temp.punto(7,23,24,'  Plaza   del sur  '))), 'true', 'reemplaza la lista');
select is((select concat_ws('|', dia, desde, hasta, lugar) from public.puntos_entrega where vendedor_id = pg_temp.uid(8001)),
  '7|23|24|Plaza del sur', 'limpio y único');
select is(pg_temp.guardar('[]'), 'true', 'vacía vale');
select is((select count(*)::int from public.puntos_entrega where vendedor_id = pg_temp.uid(8001)), 0, 'sin puntos');

-- ── Fechas ofrecidas (hora de Bolivia) ──────────────────────────────────────
-- 2027-03-01 es lunes.
select pg_temp.guardar(jsonb_build_array(pg_temp.punto(1,12,14)));
create function pg_temp.libres(ahora text) returns text language sql as $$
  select coalesce(string_agg(to_char(inicio at time zone 'America/La_Paz', 'DD HH24:MI') || '>' ||
      to_char(fin at time zone 'America/La_Paz', 'DD HH24:MI'), ',' order by inicio), '-')
    from moderacion.entregas_libres(pg_temp.uid(8001), ahora::timestamptz) $$;
select is(pg_temp.libres('2027-03-01 09:00:00-04'), '01 12:00>01 14:00', 'a 3 horas justas: hoy, y no la de la otra semana');
select is(pg_temp.libres('2027-03-01 09:00:01-04'), '08 12:00>08 14:00', 'a menos de 3 horas: la semana que viene');
select is(pg_temp.libres('2027-03-01 13:00:00Z'), '01 12:00>01 14:00', 'igual con la hora en UTC');
select pg_temp.guardar(jsonb_build_array(pg_temp.punto(1,22,24)));
select is(pg_temp.libres('2027-03-02 02:00:00Z'), '08 22:00>09 00:00', 'martes en UTC es lunes en Bolivia; 24 es la medianoche');
select pg_temp.guardar(pg_temp.semana());
select is((select count(*)::int || ':' || count(distinct punto_id) from moderacion.entregas_libres(pg_temp.uid(8001), clock_timestamp())),
  '7:7', 'cada punto una vez');

-- ── Elegir ──────────────────────────────────────────────────────────────────
select pg_temp.ganada(1);
select is(pg_temp.disponible(1), 'false:0', 'sin pagar no hay entregas');
select is(pg_temp.coordinar(1), 'NO_DISPONIBLE', 'ni se elige');
select is(pg_temp.pagar(1), 'pagado', 'se paga sin haber elegido');
select is(pg_temp.estado(1), 'pago_confirmado', 'queda paga');
select is(pg_temp.disponible(1), 'true:7', 'habilitada');
select is(pg_temp.disponible(1, 8001), 'true:7', 'quien vende también las ve');
select is(pg_temp.disponible(1, 8003), 'ORDEN_NO_ENCONTRADA', 'un tercero no');
select is(pg_temp.disponible(1, null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.coordinar(1, 8001), 'ORDEN_NO_ENCONTRADA', 'quien vende no elige');
select is(pg_temp.coordinar(1, 8003), 'ORDEN_NO_ENCONTRADA', 'un tercero tampoco');
select is(pg_temp.coordinar(1, null), 'SIN_SESION', 'sin sesión no');
select pg_temp.como(8002);
select is(pg_temp.cod(public.elegir_entrega(pg_temp.o(1), null)), 'FORMA_INVALIDA', 'sin forma');
select is(pg_temp.cod(public.elegir_entrega(pg_temp.o(1), 'yango')), 'FORMA_INVALIDA', 'otra forma');
select is(pg_temp.cod(public.elegir_entrega(pg_temp.o(1), 'punto', extensions.gen_random_uuid(), now())),
  'ENTREGA_NO_DISPONIBLE', 'punto inexistente');
select is(pg_temp.cod(public.elegir_entrega(pg_temp.o(1), 'punto', (pg_temp.opcion(1)->>'punto_id')::uuid,
  (pg_temp.opcion(1)->>'inicio')::timestamptz + interval '1 hour')), 'ENTREGA_NO_DISPONIBLE', 'otra hora');
select is(pg_temp.guardar(jsonb_build_array(pg_temp.punto(1,9,10)), 8004), 'true', 'otro vendedor tiene puntos');
select pg_temp.como(8002);
select is(pg_temp.cod(public.elegir_entrega(pg_temp.o(1), 'punto', p.id,
    (select inicio from moderacion.entregas_libres(p.vendedor_id, clock_timestamp())))), 'ENTREGA_NO_DISPONIBLE', 'no el de otro')
  from public.puntos_entrega p where p.vendedor_id = pg_temp.uid(8004);
select is(pg_temp.elegir(1), 'pago_confirmado', 'elige un punto');
select is(pg_temp.coord(1), 'punto|Plaza principal|h|1', 'copiado en la orden');
select is((select modalidad is null and direccion is null and horario_fin - horario = interval '24 hours'
  and confirmado_comprador_en is not null and confirmado_vendedor_en is not null
  from public.coordinacion_entrega where orden_id = pg_temp.o(1)), true, 'franja completa');
select is((select count(*)::int from moderacion.avisos_telefono), 0, 'la primera elección no avisa');
select is(pg_temp.elegir(1), 'pago_confirmado', 'repetir');
select is(pg_temp.coord(1), 'punto|Plaza principal|h|1', 'sin revisión nueva');
select is(pg_temp.elegir(1, 2), 'pago_confirmado', 'cambia de fecha');
select is((select string_agg(tipo || ':' || destinatario_id::text, ',') from moderacion.avisos_telefono),
  'horario_cambiado:' || pg_temp.uid(8001), 'avisa solo a quien vende');
select is((select datos->>'rol' = 'vendedor' and (datos->>'horario')::timestamptz =
    (select horario from public.coordinacion_entrega where orden_id = pg_temp.o(1)) from moderacion.avisos_telefono), true, 'con el horario');

-- Lo elegido no cambia si el vendedor edita sus puntos.
select set_config('test.copia', (select concat_ws('|', horario, horario_fin, lugar) from public.coordinacion_entrega
  where orden_id = pg_temp.o(1)), true);
select pg_temp.guardar(jsonb_build_array(pg_temp.punto(1,9,10,'Otro lugar')));
select is((select concat_ws('|', horario, horario_fin, lugar) from public.coordinacion_entrega where orden_id = pg_temp.o(1)),
  current_setting('test.copia'), 'copia del lugar y la hora');
select is(pg_temp.coordinar(1), 'pago_confirmado', 'no quiere esperar');
select is(pg_temp.coord(1), 'coordinar|-|-|3', 'sin lugar ni hora');
select is((select datos ? 'horario' from moderacion.avisos_telefono order by (datos->>'revision')::int desc limit 1), false,
  'el aviso va sin horario');
select pg_temp.coordinar(1);
select is((select count(*)::int from moderacion.avisos_telefono), 2, 'repetir no avisa');
select is((select count(*)::int from public.tomar_avisos_telefono(10)), 1, 'solo vale el último cambio');
select pg_temp.guardar(pg_temp.semana());
select pg_temp.elegir(1, n) from unnest(array[1,2]) n;
select pg_temp.coordinar(1);
select pg_temp.elegir(1, 3);
select pg_temp.coordinar(1);
select is((select count(*)::int from moderacion.avisos_telefono), 5, 'como mucho 5 en 24 horas');

select is(pg_temp.marcar(1), 'entregado', 'se marca con la compra paga');
select is(pg_temp.coordinar(1), 'ENTREGA_YA_REGISTRADA', 'ya no se cambia');

-- ── Subasta sin proveedor de pagos ──────────────────────────────────────────
update moderacion.pagos_config set proveedor = null;
select pg_temp.ganada(2);
select is(pg_temp.disponible(2), 'true:7', 'se coordina igual');
select is(pg_temp.contacto(2, 8002), '59170008001', 'y hay WhatsApp');
select is(pg_temp.elegir(2), 'pago_pendiente', 'elegida, sin fingir el pago');
select is(pg_temp.coordinar(2), 'pago_pendiente', 'y se cambia');
select is((select count(*)::int from public.cobros where orden_id = pg_temp.o(2)), 0, 'sin cobro');
update moderacion.pagos_config set proveedor = 'simulado';
select is(pg_temp.disponible(2), 'false:0', 'con proveedor vuelve a pedir el pago');
select is(pg_temp.contacto(2, 8002), 'NO_DISPONIBLE', 'sin contacto');
select is(pg_temp.pagar(2), 'pagado', 'y se puede pagar');
select is(pg_temp.estado(2), 'pago_confirmado', 'paga');
select is(pg_temp.coord(2), 'coordinar|-|-|2', 'lo elegido queda');

-- ── Cancelada, cerrada, reclamo ─────────────────────────────────────────────
select pg_temp.nueva(3);
update public.ordenes set estado = 'cancelada' where id = pg_temp.o(3);
select is(pg_temp.disponible(3), 'false:0', 'cancelada: nada');
select is(pg_temp.coordinar(3), 'ORDEN_CERRADA', 'no se elige');
select is(pg_temp.contacto(3, 8002) || ' ' || pg_temp.contacto(3, 8001), 'NO_DISPONIBLE NO_DISPONIBLE', 'sin contacto');
select pg_temp.nueva(4);
select pg_temp.pagada_hace(4, '3 days');
select is(pg_temp.no(4), 'true', 'todavía no, sin elegir, a los 3 días');
select is(pg_temp.coordinar(4), 'RECLAMO_ABIERTO', 'con reclamo no se elige');
select pg_temp.suspender(8002);
select pg_temp.como(8002);
select is(pg_temp.cod(public.elegir_entrega(pg_temp.o(4), 'coordinar')), 'CUENTA_RESTRINGIDA', 'restringido no elige');
select pg_temp.suspender(8002, false);

-- ── "Ya lo recibí" sin entrega marcada ──────────────────────────────────────
select pg_temp.nueva(10);
select is(pg_temp.si(10), 'SIN_ENTREGA', 'sin elección no');
select pg_temp.elegir(10);
select pg_temp.mover(10, '1 minute');
select is(pg_temp.si(10), 'SIN_ENTREGA', 'con punto, antes de la franja no');
select pg_temp.mover(10, '-1 second');
select is(pg_temp.si(10, 8001), 'ORDEN_NO_ENCONTRADA', 'quien vende no');
select is(pg_temp.si(10), 'completada', 'desde que empieza');
select pg_temp.nueva(11);
select pg_temp.coordinar(11);
select is(pg_temp.si(11), 'completada', 'con "coordinar", apenas elige');
select is((select estado::text from public.cobros where orden_id = pg_temp.o(11)), 'por_pagar', 'liberado');
select pg_temp.nueva(12);
select is(pg_temp.marcar(12), 'entregado', 'se marca aunque no haya elegido');
select is((select estado::text from public.cobros where orden_id = pg_temp.o(12)), 'retenido', 'sigue retenido');
select is(pg_temp.si(12), 'completada', 'y ahí vale sin elección');

-- ── "Todavía no" ────────────────────────────────────────────────────────────
select pg_temp.nueva(20);
select pg_temp.elegir(20);
select pg_temp.mover(20, '-59 minutes');
select pg_temp.pagada_hace(20, '4 days');
select is(pg_temp.no(20), 'TODAVIA_NO', 'con punto, hasta que termine la franja, aunque pasen 3 días');
select pg_temp.mover(20, '-61 minutes');
select is(pg_temp.no(20), 'true', 'al terminar');
select pg_temp.nueva(21);
select pg_temp.coordinar(21);
select pg_temp.pagada_hace(21, '2 days 23 hours');
select is(pg_temp.no(21), 'TODAVIA_NO', 'coordinar: antes de 3 días');
select pg_temp.pagada_hace(21, '3 days');
select is(pg_temp.no(21), 'true', 'a los 3 días');
select pg_temp.nueva(22);
select pg_temp.elegir(22);
select pg_temp.mover(22, '2 days');
select pg_temp.pagada_hace(22, '6 days 23 hours');
select is(pg_temp.no(22), 'TODAVIA_NO', 'franja por venir: antes de 7 días');
select pg_temp.pagada_hace(22, '7 days');
select is(pg_temp.no(22), 'true', 'a los 7 días');
select pg_temp.nueva(23);
select pg_temp.marcar(23);
select is(pg_temp.no(23), 'true', 'marcada: enseguida');

-- ── 14 días ─────────────────────────────────────────────────────────────────
select pg_temp.nueva(30);
select pg_temp.elegir(30);
select pg_temp.pagada_hace(30, '13 days 23 hours');
select is(moderacion.tipo_caso(pg_temp.o(30)), null, 'antes de 14 días');
select pg_temp.pagada_hace(30, '14 days');
select is(moderacion.tipo_caso(pg_temp.o(30)), 'sin_movimiento', 'a los 14 días');
select pg_temp.como(8006);
select is((select c->>'forma' = 'punto' and c->>'lugar' = 'Plaza principal' and c->>'horario' is not null and c->>'horario_fin' is not null
    and not c ?| array['faltas_comprador','faltas_vendedor','envios']
  from jsonb_array_elements(public.casos_remata()->'casos') c where c->>'orden_id' = pg_temp.o(30)::text), true, 'datos del caso');

-- ── WhatsApp ────────────────────────────────────────────────────────────────
select pg_temp.nueva(40);
select is(pg_temp.contacto(40, 8002), '59170008001', 'el número verificado, no el de usuarios');
select is(pg_temp.contacto(40, 8001), '59170008002', 'al revés, con 591');
select is(pg_temp.contacto(40, 8003), 'ORDEN_NO_ENCONTRADA', 'un tercero no');
select is(pg_temp.contacto(40, 8006), 'ORDEN_NO_ENCONTRADA', 'ni quien administra');
select is(pg_temp.contacto(40, null), 'SIN_SESION', 'sin sesión');
select pg_temp.suspender(8001);
select is(pg_temp.contacto(40, 8002), 'NO_DISPONIBLE', 'la otra cuenta restringida');
select is(pg_temp.contacto(40, 8001), 'CUENTA_RESTRINGIDA', 'la propia');
select pg_temp.suspender(8001, false);
select pg_temp.nueva(41, 8004);
select is(pg_temp.contacto(41, 8002), 'SIN_TELEFONO', 'sin verificar');
select pg_temp.ganada(42);
select is(pg_temp.contacto(42, 8002), 'NO_DISPONIBLE', 'sin pagar');

-- ── Lectura pública ─────────────────────────────────────────────────────────
select set_config('test.puntos', (select count(*)::text from public.puntos_entrega), true);
select pg_temp.como(null);
set local role anon;
select is((select count(*)::text from public.puntos_entrega), current_setting('test.puntos'), 'anon los ve');
select throws_ok($$delete from public.puntos_entrega$$, '42501', null, 'anon no borra');
select throws_ok($$select public.contacto_orden(pg_temp.o(40))$$, '42501', null, 'anon no pide contacto');
reset role;
select pg_temp.como(8003);
set local role authenticated;
select is((select count(*)::text from public.puntos_entrega), current_setting('test.puntos'), 'cualquiera con sesión los ve');
select throws_ok($$insert into public.puntos_entrega(vendedor_id,dia,desde,hasta,lugar)
  values (pg_temp.uid(8003),1,1,2,'Una plaza')$$, '42501', null, 'no escribe directo');
select is((select count(*)::int from public.coordinacion_entrega), 0, 'un tercero no ve coordinaciones');
reset role;
select pg_temp.suspender(8003);
set local role authenticated;
select is((select count(*)::int from public.puntos_entrega), 0, 'restringido no lee');
reset role;
select pg_temp.suspender(8003, false);

-- ── Recordatorio ────────────────────────────────────────────────────────────
delete from moderacion.avisos_telefono;
delete from public.coordinacion_entrega;
select pg_temp.nueva(50);
select pg_temp.elegir(50);
select pg_temp.mover(50, '5 hours');
create function pg_temp.recordar(k int, antes interval) returns text language plpgsql as $$
begin
  perform moderacion.recordar_entregas((select horario from public.coordinacion_entrega where orden_id = pg_temp.o(k)) - antes);
  return (select count(*)::text from moderacion.avisos_telefono where orden_id = pg_temp.o(k) and tipo = 'recordatorio');
end $$;
select is(pg_temp.recordar(50, '1 hour 1 second'), '0', 'antes de la hora previa no');
select is(pg_temp.recordar(50, '0'), '0', 'a la hora ya no');
select is(pg_temp.recordar(50, '1 hour'), '2', 'a los dos');
select is(pg_temp.recordar(50, '30 minutes'), '2', 'sin repetir');
select is((select string_agg(distinct k, ',') from moderacion.avisos_telefono, jsonb_object_keys(datos) k), 'horario,rol', 'datos mínimos');
select is((select bool_and(vence_en = (datos->>'horario')::timestamptz) from moderacion.avisos_telefono), true, 'vence a la hora');
update moderacion.avisos_telefono set vence_en = clock_timestamp() + interval '1 hour';
select is((select count(*)::int from public.tomar_avisos_telefono(10)), 2, 'vigentes');
update moderacion.avisos_telefono set tomado_en = null;
select pg_temp.marcar(50);
delete from moderacion.avisos_telefono where tipo = 'te_llego';
select is((select count(*)::int from public.tomar_avisos_telefono(10)), 0, 'entregada ya no se recuerda');
delete from moderacion.avisos_telefono;
select pg_temp.nueva(51);
select pg_temp.elegir(51);
select pg_temp.mover(51, '5 hours');
select pg_temp.suspender(8001);
select is(pg_temp.recordar(51, '1 hour'), '0', 'con cuenta restringida no');
select pg_temp.suspender(8001, false);
select is(pg_temp.recordar(51, '1 hour'), '2', 'habilitada sí');
select pg_temp.coordinar(51);
select is((select count(*)::int from public.tomar_avisos_telefono(10) where tipo = 'recordatorio'), 0, 'cambió: ya no vale');
select pg_temp.nueva(52);
select pg_temp.coordinar(52);
select moderacion.recordar_entregas(clock_timestamp());
select is((select count(*)::int from moderacion.avisos_telefono where orden_id = pg_temp.o(52)), 0, '"coordinar" no tiene recordatorio');
select pg_temp.nueva(53);
select pg_temp.elegir(53);
select pg_temp.mover(53, '30 minutes');
update public.ordenes set estado = 'cancelada' where id = pg_temp.o(53);
select is(pg_temp.recordar(53, '30 minutes'), '0', 'cancelada no');

select * from finish();
rollback;
