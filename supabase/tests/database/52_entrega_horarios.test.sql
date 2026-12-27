-- Horarios de entrega: configuración del vendedor, horarios disponibles, elegir y cambiar.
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

-- Hora en punto de Bolivia, h horas después de la actual.
create function pg_temp.slot(h int) returns timestamptz language sql
as $$ select (date_trunc('hour', now() at time zone 'America/La_Paz') + make_interval(hours => h)) at time zone 'America/La_Paz' $$;
create function pg_temp.lp(t text) returns timestamptz language sql
as $$ select t::timestamp at time zone 'America/La_Paz' $$;
create function pg_temp.todo_el_dia() returns jsonb language sql
as $$ select jsonb_agg(jsonb_build_object('dia', d, 'desde', 0, 'hasta', 24)) from generate_series(1, 7) d $$;

create function pg_temp.crear_orden(k int, estado public.estado_orden default 'pendiente_coordinacion', vendedor int default 5201)
returns void language sql security definer as $$
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(5100+k), pg_temp.uid(vendedor), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
  values (pg_temp.uid(5400+k), pg_temp.uid(5100+k), pg_temp.uid(vendedor), 'finalizada', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 day');
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
  values (pg_temp.o(k), pg_temp.uid(5400+k), pg_temp.uid(5100+k), pg_temp.uid(vendedor), pg_temp.uid(5202), 100, 7, estado);
$$;

create function pg_temp.guardar(franjas jsonb default null, paga text default 'comprador', retiro boolean default true,
  direccion text default 'Calle Retiro 1', n int default 5201) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.guardar_envios(direccion, paga, retiro, coalesce(franjas, pg_temp.todo_el_dia())));
end $$;
create function pg_temp.elegir(k int, horario timestamptz, modalidad public.modalidad_entrega default 'delivery',
  direccion text default 'Av. Banzer 123', n int default 5202) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.elegir_horario(pg_temp.o(k), modalidad, direccion, horario));
end $$;
create function pg_temp.cambiar(k int, horario timestamptz, n int default 5202) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.cambiar_horario(pg_temp.o(k), horario));
end $$;
create function pg_temp.retiro(k int, n int default 5202) returns text language plpgsql as $$
declare x jsonb;
begin
  perform pg_temp.como(n);
  x := public.direccion_retiro(pg_temp.o(k));
  return coalesce(x->>'codigo', x->>'direccion');
end $$;

-- Lecturas sin RLS.
create function pg_temp.fila(k int) returns text language sql security definer as $$
  select to_jsonb(c)::text from public.coordinacion_entrega c where orden_id = pg_temp.o(k) $$;
create function pg_temp.estado(k int) returns text language sql security definer
as $$ select estado::text from public.ordenes where id = pg_temp.o(k) $$;
create function pg_temp.acordado(k int) returns timestamptz language sql security definer
as $$ select moderacion.horario_acordado(pg_temp.o(k)) $$;
create function pg_temp.config() returns text language sql security definer as $$
  select coalesce((select concat_ws('|', direccion_retiro, paga, retiro_en_persona) from public.envios_config
                    where vendedor_id = pg_temp.uid(5201)), '-') || '/' ||
    coalesce((select string_agg(concat_ws(':', dia, desde, hasta), ',' order by dia, desde) from public.envios_franjas
               where vendedor_id = pg_temp.uid(5201)), '-') $$;
create function pg_temp.libres(ahora text, franjas jsonb) returns text language plpgsql security definer as $$
begin
  delete from public.envios_franjas where vendedor_id = pg_temp.uid(5207);
  insert into public.envios_franjas(vendedor_id, dia, desde, hasta)
  select pg_temp.uid(5207), (f->>'dia')::int, (f->>'desde')::int, (f->>'hasta')::int from jsonb_array_elements(franjas) f;
  return coalesce((select string_agg(to_char(h at time zone 'America/La_Paz', 'MM-DD HH24:MI'), ',' order by h)
    from moderacion.horarios_libres(pg_temp.uid(5207), pg_temp.lp(ahora)) h), '-');
end $$;
create function pg_temp.suspender(n int, si boolean default true) returns void language plpgsql security definer as $$
begin
  if si then insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(n), 'en_revision');
  else delete from moderacion.cuentas where usuario_id = pg_temp.uid(n); end if;
end $$;

-- 5201 vende con horarios, 5202 compra, 5205 tercero, 5207 solo para los límites, 5208 vende sin horarios
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(5201,5208) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7520' || n, 'Nombre Apellido' from generate_series(5201,5208) n;
insert into public.envios_config(vendedor_id, direccion_retiro, paga, retiro_en_persona)
values (pg_temp.uid(5207), 'Límites', 'comprador', false);
update moderacion.pagos_config set proveedor = 'simulado';

-- ── Disponibilidad: límites en hora de Bolivia (2027-01-11 es lunes) ────────
select is(pg_temp.libres('2027-01-11 12:00', '[{"dia":1,"desde":14,"hasta":17}]'),
  '01-11 15:00,01-11 16:00', 'con 3 horas justas entra; con menos no');
select is(pg_temp.libres('2027-01-11 12:00:01', '[{"dia":1,"desde":15,"hasta":17}]'),
  '01-11 16:00', 'un segundo menos de 3 horas queda fuera');
select is(pg_temp.libres('2027-01-11 12:00', '[{"dia":1,"desde":11,"hasta":14}]'),
  '01-18 11:00,01-18 12:00', 'hasta 7 días adelante, inclusive; después no');
select is(pg_temp.libres('2027-01-11 22:00', '[{"dia":2,"desde":0,"hasta":2}]'),
  '01-12 01:00', 'las 3 horas cruzan la medianoche');
select is(pg_temp.libres('2027-01-11 12:00', '[{"dia":1,"desde":22,"hasta":24}]'),
  '01-11 22:00,01-11 23:00', 'el día es el de Bolivia aunque en UTC ya sea mañana');
select is(pg_temp.libres('2027-01-17 12:00', '[{"dia":7,"desde":20,"hasta":21},{"dia":1,"desde":8,"hasta":9}]'),
  '01-17 20:00,01-18 08:00', 'domingo es 7 y lunes es 1');

-- ── Permisos ────────────────────────────────────────────────────────────────
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'), f)
  from unnest(array[
    'public.guardar_envios(text,text,boolean,jsonb)', 'public.horarios_disponibles(uuid)',
    'public.elegir_horario(uuid,public.modalidad_entrega,text,timestamptz)', 'public.cambiar_horario(uuid,timestamptz)',
    'public.direccion_retiro(uuid)']) f;
select ok(not has_function_privilege('authenticated', 'moderacion.horarios_libres(uuid,timestamptz)', 'execute')
  and not has_function_privilege('anon', 'moderacion.horarios_libres(uuid,timestamptz)', 'execute'), 'la disponibilidad es interna');
select ok((select bool_and(relrowsecurity) from pg_class
  where oid in ('public.envios_config'::regclass, 'public.envios_franjas'::regclass)), 'con RLS');
select ok(not has_table_privilege('anon', t, 'select') and not has_table_privilege('authenticated', t, 'insert')
    and not has_table_privilege('authenticated', t, 'update') and not has_table_privilege('authenticated', t, 'delete'), t || ' sin escritura directa')
  from unnest(array['public.envios_config', 'public.envios_franjas']) t;

set local role authenticated;

-- ── Configuración del vendedor ──────────────────────────────────────────────
select is(pg_temp.guardar(n => null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.guardar(direccion => '   '), 'DIRECCION_INVALIDA', 'dirección vacía');
select is(pg_temp.guardar(direccion => null), 'DIRECCION_INVALIDA', 'dirección ausente');
select is(pg_temp.guardar(direccion => repeat('a', 201)), 'DIRECCION_INVALIDA', 'dirección de 201');
select is(pg_temp.guardar(paga => 'remata'), 'PAGA_INVALIDA', 'quién paga');
select is(pg_temp.guardar(paga => null), 'PAGA_INVALIDA', 'quién paga ausente');
select is(pg_temp.guardar(retiro => null), 'RETIRO_INVALIDO', 'retiro ausente');
select is(pg_temp.guardar(x::jsonb), 'FRANJAS_INVALIDAS', 'franjas inválidas: ' || x)
  from unnest(array[
    'null', '{}', '[]', '[1]', '[{"dia":1,"desde":9}]', '[{"dia":0,"desde":9,"hasta":10}]',
    '[{"dia":8,"desde":9,"hasta":10}]', '[{"dia":1,"desde":10,"hasta":10}]', '[{"dia":1,"desde":11,"hasta":10}]',
    '[{"dia":1,"desde":-1,"hasta":10}]', '[{"dia":1,"desde":9,"hasta":25}]', '[{"dia":1,"desde":9.5,"hasta":11}]',
    '[{"dia":"1","desde":9,"hasta":10}]']) x;
select is(pg_temp.guardar((select jsonb_agg(jsonb_build_object('dia', 1, 'desde', h, 'hasta', h + 1)) from generate_series(0, 21) h)),
  'FRANJAS_INVALIDAS', 'más de 21');
select is(pg_temp.guardar('[{"dia":1,"desde":9,"hasta":12},{"dia":1,"desde":11,"hasta":13}]'), 'FRANJAS_SUPERPUESTAS', 'superpuestas');
select is(pg_temp.guardar('[{"dia":1,"desde":9,"hasta":12},{"dia":1,"desde":9,"hasta":12}]'), 'FRANJAS_SUPERPUESTAS', 'repetidas');
select is(pg_temp.config(), '-/-', 'nada de lo rechazado se guardó');
select is(pg_temp.guardar('[{"dia":1,"desde":9,"hasta":12},{"dia":1,"desde":12,"hasta":13},{"dia":2,"desde":9,"hasta":12}]',
  direccion => '  ' || repeat('a', 200) || '  '), 'true', 'guarda; contiguas valen y la dirección se recorta');
select is(pg_temp.config(), repeat('a', 200) || '|comprador|t/1:9:12,1:12:13,2:9:12', 'guardado');
select is(pg_temp.guardar((select jsonb_agg(jsonb_build_object('dia', 1, 'desde', h, 'hasta', h + 1)) from generate_series(0, 20) h)),
  'true', '21 franjas');
select is(pg_temp.guardar('[{"dia":3,"desde":0,"hasta":24}]', 'vendedor', false, 'Otra 2'), 'true', 'reemplaza');
select is(pg_temp.config(), 'Otra 2|vendedor|f/3:0:24', 'reemplazo completo');
select is(pg_temp.guardar('[]'), 'FRANJAS_INVALIDAS', 'rechazo');
select is(pg_temp.config(), 'Otra 2|vendedor|f/3:0:24', 'el rechazo no pisa lo anterior');
select is(pg_temp.guardar(), 'true', 'todo el día');
select pg_temp.como(5201);
select is((select count(*)::int from public.envios_config), 1, 'el dueño lee su dirección');
select is((select count(*)::int from public.envios_franjas), 7, 'y sus franjas');
select pg_temp.como(5202);
select is((select count(*)::int from public.envios_config) + (select count(*)::int from public.envios_franjas), 0,
  'otro no lee nada');
select throws_ok('update public.envios_config set paga = ''vendedor''', '42501', null, 'ni escribe directo');

-- ── Lectura de horarios ─────────────────────────────────────────────────────
select pg_temp.crear_orden(1);
select pg_temp.como(5202);
select is((select (x->>'ok') || '|' || (x->>'configurado') || '|' || (x->>'paga') || '|' || (x->>'retiro_en_persona')
    || '|' || ((x->'horarios'->>0)::timestamptz >= now() + interval '3 hours')::text
    || '|' || ((x->'horarios'->>-1)::timestamptz <= clock_timestamp() + interval '7 days')::text
    || '|' || (jsonb_array_length(x->'horarios') between 164 and 166)::text
    from public.horarios_disponibles(pg_temp.o(1)) x), 'true|true|comprador|true|true|true|true', 'quien compra ve horarios');
select ok(position('Calle Retiro' in public.horarios_disponibles(pg_temp.o(1))::text) = 0, 'sin la dirección de retiro');
select pg_temp.como(5201);
select is(public.horarios_disponibles(pg_temp.o(1))->>'ok', 'true', 'el vendedor también');
select pg_temp.como(5205);
select is(public.horarios_disponibles(pg_temp.o(1))->>'codigo', 'ORDEN_NO_ENCONTRADA', 'un tercero no');
select pg_temp.como(null);
select is(public.horarios_disponibles(pg_temp.o(1))->>'codigo', 'SIN_SESION', 'sin sesión');
select pg_temp.crear_orden(9, 'pendiente_coordinacion', 5208);
select pg_temp.como(5202);
select is(public.horarios_disponibles(pg_temp.o(9)), '{"ok":true,"configurado":false,"paga":null,"retiro_en_persona":false,"horarios":[]}'::jsonb,
  'sin configurar');
select is(pg_temp.elegir(9, pg_temp.slot(5)), 'SIN_HORARIOS', 'no se elige sin configuración');

-- ── Elegir ──────────────────────────────────────────────────────────────────
select is(pg_temp.elegir(1, pg_temp.slot(5), n => null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.elegir(1, pg_temp.slot(5), n => 5201), 'ORDEN_NO_ENCONTRADA', 'el vendedor no elige');
select is(pg_temp.elegir(1, pg_temp.slot(5), n => 5205), 'ORDEN_NO_ENCONTRADA', 'ni un tercero');
select is(pg_temp.elegir(1, pg_temp.slot(5), modalidad => null), 'MODALIDAD_INVALIDA', 'modalidad');
select is(pg_temp.elegir(1, pg_temp.slot(5), direccion => '  '), 'DIRECCION_INVALIDA', 'dirección de entrega');
select is(pg_temp.elegir(1, pg_temp.slot(5), direccion => repeat('a', 201)), 'DIRECCION_INVALIDA', 'larga');
select is(pg_temp.elegir(1, h), 'HORARIO_NO_DISPONIBLE', 'horario no disponible ' || coalesce(h::text, 'nulo'))
  from unnest(array[null, pg_temp.slot(2), pg_temp.slot(5) + interval '30 minutes', pg_temp.slot(169)]) h;
select is(pg_temp.fila(1), null, 'los rechazos no crean coordinación');
select is(pg_temp.estado(1), 'pendiente_coordinacion', 'ni cambian la orden');
select is(pg_temp.cambiar(1, pg_temp.slot(6)), 'SIN_HORARIO', 'sin horario acordado no se cambia');
select is(pg_temp.elegir(1, pg_temp.slot(5), direccion => '  Av. Banzer 123 '), 'pago_pendiente', 'subasta: pasa a pagar');
select is(pg_temp.estado(1), 'pago_pendiente', 'orden');
select is(pg_temp.acordado(1), pg_temp.slot(5), 'horario_acordado lo ve');
select is((select concat_ws('|', modalidad, direccion, propuesto_por, confirmado_comprador_en is not null,
    confirmado_vendedor_en is not null, revision, paga_envio, cambiado_por is null)
    from public.coordinacion_entrega where orden_id = pg_temp.o(1)),
  'delivery|Av. Banzer 123|' || pg_temp.uid(5202) || '|t|t|1|comprador|t', 'las dos confirmaciones hechas');
select set_config('test.fila', pg_temp.fila(1), true);
select is(pg_temp.elegir(1, pg_temp.slot(5)), 'pago_pendiente', 'repetir responde igual');
select is(pg_temp.elegir(1, pg_temp.slot(6)), 'HORARIO_YA_ELEGIDO', 'otro horario se cambia, no se elige');
select is(pg_temp.elegir(1, pg_temp.slot(5), direccion => 'Otra'), 'HORARIO_YA_ELEGIDO', 'ni otra dirección');
select is(pg_temp.fila(1), current_setting('test.fila'), 'sin cambios');
select pg_temp.como(5202);
select is(public.proponer_entrega(pg_temp.o(1), 'pickup', null, now() + interval '1 day')->>'ok', 'false', 'ya no se propone');

-- Una propuesta vieja sin confirmar se reemplaza.
select pg_temp.crear_orden(2);
select pg_temp.como(5202);
select is(public.proponer_entrega(pg_temp.o(2), 'delivery', 'Vieja', now() + interval '1 day')->>'ok', 'true', 'propuesta anterior');
select is(pg_temp.elegir(2, pg_temp.slot(7), 'pickup', 'ignorada'), 'pago_pendiente', 'elige retirar');
select is((select concat_ws('|', modalidad, coalesce(direccion, '-'), revision, coalesce(paga_envio, '-'))
  from public.coordinacion_entrega where orden_id = pg_temp.o(2)), 'pickup|-|2|-', 'sin dirección ni pago de envío');

-- Sin retiro en persona.
select is(pg_temp.guardar(retiro => false), 'true', 'desactiva retiro');
select pg_temp.crear_orden(3);
select is(pg_temp.elegir(3, pg_temp.slot(5), 'pickup'), 'RETIRO_NO_DISPONIBLE', 'no se puede retirar');
select is(pg_temp.guardar(paga => 'vendedor'), 'true', 'vuelve');

-- ── Cambiar y no tocar lo agendado ──────────────────────────────────────────
select is((select paga_envio from public.coordinacion_entrega c, pg_temp.como(5202) where orden_id = pg_temp.o(1)),
  'comprador', 'guardar no cambia quién paga lo agendado');
select is(pg_temp.acordado(1), pg_temp.slot(5), 'ni el horario');
select is(pg_temp.cambiar(1, pg_temp.slot(6), null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.cambiar(1, pg_temp.slot(6), 5205), 'ORDEN_NO_ENCONTRADA', 'un tercero no');
select is(pg_temp.cambiar(1, pg_temp.slot(2)), 'HORARIO_NO_DISPONIBLE', 'con menos de 3 horas no');
select is(pg_temp.cambiar(1, pg_temp.slot(169)), 'HORARIO_NO_DISPONIBLE', 'ni más de 7 días');
select is(pg_temp.cambiar(1, null), 'HORARIO_NO_DISPONIBLE', 'ni nulo');
select is(pg_temp.fila(1), current_setting('test.fila'), 'los rechazos no cambian nada');
select is(pg_temp.cambiar(1, pg_temp.slot(5)), 'pago_pendiente', 'el mismo horario no hace nada');
select is(pg_temp.fila(1), current_setting('test.fila'), 'igual');
select is(pg_temp.cambiar(1, pg_temp.slot(8), 5201), 'pago_pendiente', 'el vendedor cambia y la orden sigue igual');
select is(pg_temp.acordado(1), pg_temp.slot(8), 'nuevo horario acordado');
select is((select concat_ws('|', modalidad, direccion, revision, cambiado_por, cambiado_en is not null, paga_envio)
    from public.coordinacion_entrega where orden_id = pg_temp.o(1)),
  'delivery|Av. Banzer 123|2|' || pg_temp.uid(5201) || '|t|comprador', 'conserva modalidad y dirección y guarda quién');
select is(pg_temp.cambiar(1, pg_temp.slot(9)), 'pago_pendiente', 'quien compra también');
select pg_temp.como(5202);
select is((select cambiado_por from public.coordinacion_entrega where orden_id = pg_temp.o(1)), pg_temp.uid(5202), 'quién');

reset role;
update public.coordinacion_entrega set horario = clock_timestamp() where orden_id = pg_temp.o(1);
set local role authenticated;
select set_config('test.fila', pg_temp.fila(1), true);
select is(pg_temp.cambiar(1, pg_temp.slot(6)), 'HORARIO_EMPEZADO', 'empezado no se cambia');
select is(pg_temp.cambiar(1, pg_temp.slot(6), 5201), 'HORARIO_EMPEZADO', 'tampoco el vendedor');
select is(pg_temp.fila(1), current_setting('test.fila'), 'sin cambios');

-- Órdenes cerradas, canceladas o en camino.
reset role;
update public.ordenes set estado = 'en_camino' where id = pg_temp.o(2);
set local role authenticated;
select is(pg_temp.cambiar(2, pg_temp.slot(6)), 'ORDEN_EN_CAMINO', 'en camino');
select is(pg_temp.elegir(2, pg_temp.slot(6)), 'ORDEN_NO_COORDINABLE', 'ni se elige');
reset role;
update public.ordenes set estado = 'completada' where id = pg_temp.o(2);
set local role authenticated;
select is(pg_temp.cambiar(2, pg_temp.slot(6)), 'ORDEN_CERRADA', 'completada');
reset role;
update public.ordenes set estado = 'cancelada' where id = pg_temp.o(2);
set local role authenticated;
select is(pg_temp.cambiar(2, pg_temp.slot(6)), 'ORDEN_CERRADA', 'cancelada');
select is(pg_temp.elegir(2, pg_temp.slot(7), 'pickup'), 'ORDEN_NO_COORDINABLE', 'cancelada ni repitiendo');
select is(pg_temp.retiro(2), 'NO_DISPONIBLE', 'cancelada no muestra el retiro');

-- ── Retiro, live, entrega y reclamo ─────────────────────────────────────────
select is(pg_temp.elegir(3, pg_temp.slot(5), 'pickup'), 'pago_pendiente', 'retira en persona');
select is(pg_temp.retiro(3), 'NO_DISPONIBLE', 'sin pagar no ve la dirección');
select pg_temp.como(5202);
select is(public.simular_pago((public.crear_pago_orden(pg_temp.o(3))->>'pago_id')::uuid)->>'estado', 'pagado', 'paga');
select is(pg_temp.retiro(3), 'Calle Retiro 1', 'pagado la ve');
select is(pg_temp.retiro(3, 5201), 'ORDEN_NO_ENCONTRADA', 'solo quien compra');
select is(pg_temp.retiro(3, 5205), 'ORDEN_NO_ENCONTRADA', 'ni un tercero');
select is(pg_temp.retiro(3, null), 'SIN_SESION', 'sin sesión');
select is(pg_temp.cambiar(3, pg_temp.slot(10)), 'pago_confirmado', 'pagada se puede cambiar');

-- Live: ya pagado, queda en pago_confirmado.
reset role;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
values (pg_temp.uid(5190), pg_temp.uid(5201), 'otros','otros-otros','Del live','Descripción.','buen_estado','borrador',50);
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values (pg_temp.uid(5191),pg_temp.uid(5201),'Live','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en) values (pg_temp.uid(5192),pg_temp.uid(5191),pg_temp.uid(5190),200,1,now());
set local role authenticated;
select pg_temp.como(5202);
select public.simular_pago((public.crear_pago_reserva((public.reservar_producto_live(pg_temp.uid(5192), 200)->>'reserva_id')::uuid)->>'pago_id')::uuid);
reset role;
select set_config('test.live', (select id::text from public.ordenes where producto_id = pg_temp.uid(5190)), true);
set local role authenticated;
select pg_temp.como(5202);
select is(pg_temp.cod(public.elegir_horario(current_setting('test.live')::uuid, 'delivery', 'Calle 3', pg_temp.slot(5))),
  'pago_confirmado', 'live: ya estaba pagado');
select pg_temp.como(5201);
select is(pg_temp.cod(public.cambiar_horario(current_setting('test.live')::uuid, pg_temp.slot(6))), 'pago_confirmado', 'y se cambia');

-- Entrega registrada y reclamo.
-- El retiro se registra desde la hora elegida.
reset role;
update public.coordinacion_entrega set horario = clock_timestamp() - interval '1 minute' where orden_id = pg_temp.o(3);
set local role authenticated;
select pg_temp.como(5201);
insert into storage.objects(bucket_id, name, owner_id) values ('evidencia-ordenes',
  pg_temp.uid(5201) || '/' || pg_temp.o(3) || '/' || pg_temp.uid(6001) || '.jpg', pg_temp.uid(5201)::text);
select is(public.registrar_entrega(pg_temp.o(3),
  pg_temp.uid(5201) || '/' || pg_temp.o(3) || '/' || pg_temp.uid(6001) || '.jpg')->>'ok', 'true', 'entrega registrada');
select is(pg_temp.cambiar(3, pg_temp.slot(6)), 'ENTREGA_YA_REGISTRADA', 'con entrega no se cambia');

select pg_temp.crear_orden(4);
select is(pg_temp.elegir(4, pg_temp.slot(5)), 'pago_pendiente', 'orden 4');
select pg_temp.como(5202);
select is(public.simular_pago((public.crear_pago_orden(pg_temp.o(4))->>'pago_id')::uuid)->>'estado', 'pagado', 'paga');
reset role;
insert into public.reclamos(orden_id, motivo, texto, created_at, vendedor_vence_en, remata_vence_en)
values (pg_temp.o(4), 'no_llego', 'No llegó.', now(), now() + interval '1 day', now() + interval '2 days');
set local role authenticated;
select is(pg_temp.cambiar(4, pg_temp.slot(6)), 'RECLAMO_ABIERTO', 'con reclamo no se cambia');
select is(pg_temp.elegir(4, pg_temp.slot(6)), 'RECLAMO_ABIERTO', 'ni se elige');

-- ── Cuentas restringidas ────────────────────────────────────────────────────
select pg_temp.crear_orden(5);
select pg_temp.suspender(5202);
select pg_temp.suspender(5201);
select is(pg_temp.guardar(), 'CUENTA_RESTRINGIDA', 'no guarda');
select is(pg_temp.elegir(5, pg_temp.slot(5)), 'CUENTA_RESTRINGIDA', 'no elige');
select is(pg_temp.cambiar(4, pg_temp.slot(6)), 'CUENTA_RESTRINGIDA', 'no cambia');
select is(pg_temp.retiro(3), 'CUENTA_RESTRINGIDA', 'no ve el retiro');
select pg_temp.como(5202);
select is(public.horarios_disponibles(pg_temp.o(5))->>'codigo', 'CUENTA_RESTRINGIDA', 'no lee horarios');
select pg_temp.como(5201);
select is((select count(*)::int from public.envios_config) + (select count(*)::int from public.envios_franjas), 0,
  'ni las tablas');
select is(pg_temp.fila(5), null, 'sin efectos');

select * from finish();
rollback;
