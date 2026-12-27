-- Los avisos por teléfono: qué se anota, a quién, hasta cuándo sirve y cómo se toma y se cierra.
-- Todo se arma relativo al reloj o con la hora inyectada: no depende de la instalación ni de la hora del día.
begin;
select no_plan();

delete from vault.secrets where name in ('avisos_telefono_url','avisos_telefono_secret');
delete from net.http_request_queue;
delete from moderacion.avisos_telefono;
update moderacion.envios_inicio set desde = '2000-01-01';

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.o(k int) returns uuid language sql as $$ select pg_temp.uid(7300 + k) $$;
create function pg_temp.cod(x jsonb) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'estado', x->>'ok') $$;

-- Orden k pagada con el flujo real; con pagada = false queda en pago_pendiente.
create function pg_temp.nueva(k int, pagada boolean default true) returns void language plpgsql as $$
declare x jsonb;
begin
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(7500+k), pg_temp.uid(7401), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
  values (pg_temp.uid(7700+k), pg_temp.uid(7500+k), pg_temp.uid(7401), 'finalizada', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 day');
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
  values (pg_temp.o(k), pg_temp.uid(7700+k), pg_temp.uid(7500+k), pg_temp.uid(7401), pg_temp.uid(7402), 100, 7, 'pago_pendiente');
  if not pagada then return; end if;
  perform pg_temp.como(7402);
  x := public.crear_pago_orden(pg_temp.o(k));
  perform public.simular_pago((x->>'pago_id')::uuid);
end $$;
create function pg_temp.agendar(k int, horario timestamptz, paga text default 'comprador',
  modalidad public.modalidad_entrega default 'delivery') returns void language sql as $$
  insert into public.coordinacion_entrega as c (orden_id, modalidad, direccion, horario, propuesto_por,
    confirmado_comprador_en, confirmado_vendedor_en, paga_envio)
  values (pg_temp.o(k), modalidad, case when modalidad = 'delivery' then 'Calle Secreta 123' end, horario,
    pg_temp.uid(7402), now(), now(), case when modalidad = 'delivery' then paga end)
  on conflict (orden_id) do update set horario = excluded.horario, revision = c.revision + 1,
    confirmado_comprador_en = now(), confirmado_vendedor_en = now();
$$;
create function pg_temp.avanzar(k int, ahora timestamptz) returns boolean language sql
as $$ select moderacion.avanzar_envio_orden(pg_temp.o(k), ahora) $$;
create function pg_temp.hora(k int) returns timestamptz language sql
as $$ select horario from public.coordinacion_entrega where orden_id = pg_temp.o(k) $$;
create function pg_temp.envio(k int) returns uuid language sql
as $$ select id from public.envios where orden_id = pg_temp.o(k) order by numero desc limit 1 $$;
create function pg_temp.costo(k int, monto numeric, ahora timestamptz default clock_timestamp()) returns text
language plpgsql as $$
begin
  perform pg_temp.como(7401);
  return pg_temp.cod(moderacion.informar_costo_envio(pg_temp.envio(k), monto, ahora));
end $$;
create function pg_temp.aprobar(k int, monto numeric) returns text language plpgsql as $$
begin
  perform pg_temp.como(7402);
  return pg_temp.cod(public.aprobar_envio(pg_temp.envio(k), monto));
end $$;
-- Envío por cotizar, dentro de su última hora.
create function pg_temp.cotizable(k int, falta interval default '30 minutes') returns void language plpgsql as $$
begin
  perform pg_temp.nueva(k);
  perform pg_temp.agendar(k, clock_timestamp() + falta);
  perform pg_temp.avanzar(k, clock_timestamp());
end $$;

-- "tipo:parte" de los avisos de la orden, ordenados.
create function pg_temp.avisos(k int) returns text language sql as $$
  select coalesce(string_agg(x, ',' order by x collate "C"), '-') from (
    select a.tipo || ':' || case a.destinatario_id when pg_temp.uid(7402) then 'c' else 'v' end as x
      from moderacion.avisos_telefono a where a.orden_id = pg_temp.o(k)) t $$;
create function pg_temp.cuantos(k int, t text) returns int language sql as $$
  select count(*)::int from moderacion.avisos_telefono where orden_id = pg_temp.o(k) and tipo = t $$;
create function pg_temp.vence(k int, t text) returns timestamptz language sql as $$
  select max(vence_en) from moderacion.avisos_telefono where orden_id = pg_temp.o(k) and tipo = t $$;
create function pg_temp.estados(k int, t text) returns text language sql as $$
  select coalesce(string_agg(estado || coalesce(':' || codigo, ''), ',' order by estado, codigo), '-')
    from moderacion.avisos_telefono where orden_id = pg_temp.o(k) and tipo = t $$;
create function pg_temp.limpiar() returns void language sql as $$ delete from moderacion.avisos_telefono $$;
create temp table tomados (id uuid, token uuid, tipo text, datos jsonb, telefono text);
create function pg_temp.tomar(n int default 50) returns int language plpgsql as $$
begin
  delete from tomados;
  insert into tomados select * from public.tomar_avisos_telefono(n);
  return (select count(*)::int from tomados);
end $$;
create function pg_temp.cerrar(resultado text, codigo text default null) returns boolean language sql
as $$ select public.cerrar_aviso_telefono((select id from tomados), (select token from tomados), resultado, codigo) $$;
create function pg_temp.abandonar() returns void language sql
as $$ update moderacion.avisos_telefono set tomado_en = clock_timestamp() - interval '5 minutes 1 second' where tomado_en is not null $$;
create function pg_temp.uno() returns text language sql as $$
  select estado || ':' || intentos || ':' || coalesce(codigo, '-') from moderacion.avisos_telefono $$;
create function pg_temp.pedidos() returns bigint language sql
as $$ select count(*) from net.http_request_queue $$;

-- 7401 vende, 7402 compra, 7406 administra
insert into auth.users(id, phone, phone_confirmed_at)
select pg_temp.uid(n), '5917000' || n, now() from unnest(array[7401,7402,7406]) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7999' || n, 'Nombre Apellido' from unnest(array[7401,7402,7406]) n;
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(7406));
update moderacion.pagos_config set proveedor = 'simulado';
insert into public.envios_config(vendedor_id, direccion_retiro, paga, retiro_en_persona)
values (pg_temp.uid(7401), 'Retiro Secreto 456', 'comprador', true);
insert into public.envios_franjas(vendedor_id, dia, desde, hasta)
select pg_temp.uid(7401), d, 0, 24 from generate_series(1,7) d;
create temp table libres as
  select h, row_number() over (order by h)::int as n from moderacion.horarios_libres(pg_temp.uid(7401), now() + interval '1 day') h;
grant select on libres to public;

-- ── Permisos ────────────────────────────────────────────────────────────────
select ok(not has_table_privilege(r, 'moderacion.avisos_telefono', p), r || ' sin ' || p)
  from unnest(array['anon','authenticated']) r, unnest(array['select','insert','update','delete']) p;
select ok((select relrowsecurity from pg_class where oid = 'moderacion.avisos_telefono'::regclass), 'con RLS');
select ok(not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
    and has_function_privilege('service_role', f, 'execute'), f || ' solo service_role')
  from unnest(array['public.tomar_avisos_telefono(integer)', 'public.cerrar_aviso_telefono(uuid,uuid,text,text)']) f;
select ok(not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('service_role', p.oid, 'execute'), p.proname || ' interna')
  from pg_proc p where p.pronamespace = 'moderacion'::regnamespace
   and p.proname in ('avisar', 'aviso_vigente', 'despachar_avisos_telefono', 'avisar_envio', 'avisar_entrega',
     'avisar_reclamo', 'avisar_resolucion', 'avisar_cambio_horario', 'avanzar_envio_orden');
select is((select count(*)::int from pg_proc where pronamespace = 'moderacion'::regnamespace
   and proname in ('avisar', 'aviso_vigente', 'despachar_avisos_telefono')), 3, 'las internas existen');
select is((select count(*)::int from cron.job where jobname = 'avisos-telefono' and schedule = '* * * * *'), 1, 'cron cada minuto');

-- ── Recordatorio ────────────────────────────────────────────────────────────
select pg_temp.nueva(1);
select pg_temp.agendar(1, now() + interval '5 hours');
select is(pg_temp.avanzar(1, pg_temp.hora(1) - interval '1 hour 1 second'), false, 'antes no');
select is(pg_temp.avisos(1), '-', 'sin avisos');
select is(pg_temp.avanzar(1, pg_temp.hora(1) - interval '1 hour'), true, 'una hora antes crea el envío');
select is(pg_temp.avisos(1), 'recordatorio:c,recordatorio:v', 'y avisa a los dos');
select is(pg_temp.vence(1, 'recordatorio'), pg_temp.hora(1), 'sirve hasta la hora');
select is(pg_temp.avanzar(1, pg_temp.hora(1) - interval '30 minutes'), false, 'repetir la tarea no cambia nada');
select is(pg_temp.cuantos(1, 'recordatorio'), 2, 'ni duplica');
select is((select string_agg(k, ',' order by k collate "C") from (select distinct jsonb_object_keys(datos) k
    from moderacion.avisos_telefono) t), 'horario,modalidad,paga,rol', 'datos mínimos');
select ok((select bool_and(datos::text !~ '(Secret|Nombre|7999|5917)' and clave !~ '(Secret|Nombre|7999|5917)')
    from moderacion.avisos_telefono), 'sin dirección, teléfono ni nombres');
-- Otro horario, otro recordatorio.
select pg_temp.agendar(1, now() + interval '9 hours');
update public.envios set estado = 'cancelado' where orden_id = pg_temp.o(1);
select pg_temp.avanzar(1, pg_temp.hora(1) - interval '1 hour');
select is(pg_temp.cuantos(1, 'recordatorio'), 4, 'otro horario avisa de nuevo');

select pg_temp.nueva(2);
select pg_temp.agendar(2, now() + interval '5 hours', null, 'pickup');
select is(pg_temp.avanzar(2, pg_temp.hora(2) - interval '1 hour'), false, 'retiro: no cambia la orden');
select is(pg_temp.avisos(2), 'recordatorio:c,recordatorio:v', 'pero recuerda');
select pg_temp.avanzar(2, pg_temp.hora(2) - interval '1 minute');
select is(pg_temp.cuantos(2, 'recordatorio'), 2, 'una sola vez');
select pg_temp.limpiar();
select pg_temp.avanzar(2, pg_temp.hora(2));
select is(pg_temp.avisos(2), '-', 'a la hora ya no');

select pg_temp.nueva(3);
select pg_temp.agendar(3, now() + interval '5 hours', null, 'pickup');
update moderacion.envios_inicio set desde = now() + interval '1 day';
select pg_temp.avanzar(3, pg_temp.hora(3) - interval '1 hour');
select is(pg_temp.avisos(3), '-', 'respeta envios_inicio');
update moderacion.envios_inicio set desde = '2000-01-01';
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(7401), 'en_revision');
select pg_temp.avanzar(3, pg_temp.hora(3) - interval '1 hour');
select is(pg_temp.avisos(3), '-', 'con cuenta restringida no');
delete from moderacion.cuentas where usuario_id = pg_temp.uid(7401);
update public.ordenes set estado = 'cancelada' where id = pg_temp.o(3);
select pg_temp.avanzar(3, pg_temp.hora(3) - interval '1 hour');
select is(pg_temp.avisos(3), '-', 'con la orden cerrada no');

-- ── Costo y aprobación ──────────────────────────────────────────────────────
select pg_temp.limpiar();
select pg_temp.cotizable(10);
select pg_temp.limpiar();
select is(pg_temp.costo(10, 18), 'por_aprobar', 'carga el costo');
select is(pg_temp.avisos(10), 'costo:c', 'avisa al comprador');
select is(pg_temp.vence(10, 'costo'), pg_temp.hora(10), 'hasta la hora');
select pg_temp.costo(10, 18);
select is(pg_temp.cuantos(10, 'costo'), 1, 'repetir no duplica');
select pg_temp.costo(10, 20);
select pg_temp.costo(10, 18);
select is(pg_temp.cuantos(10, 'costo'), 3, 'cada corrección avisa, también al volver a un valor');
select is(pg_temp.tomar(), 1, 'solo vale el último costo');
select is((select datos->>'costo' || ' ' || (datos->>'rol') || ' ' || (datos->>'titulo') || ' ' || (datos->>'subasta_id') from tomados),
  '18.00 comprador Producto 10 ' || pg_temp.uid(7710), 'con los datos para escribir el texto');
select is((select telefono from tomados), '59170007402', 'teléfono verificado de auth');
select is(pg_temp.estados(10, 'costo'), 'descartado:no_vigente,descartado:no_vigente,pendiente', 'los costos viejos se descartan');
select is(pg_temp.costo(10, 19), 'por_aprobar', 'cuarta corrección');
select pg_temp.costo(10, 21);
select pg_temp.costo(10, 22);
select pg_temp.costo(10, 23);
select is(pg_temp.cuantos(10, 'costo'), 5, 'como mucho 5 en 24 horas');
update moderacion.avisos_telefono set created_at = created_at - interval '25 hours' where orden_id = pg_temp.o(10);
select pg_temp.costo(10, 24);
select is(pg_temp.cuantos(10, 'costo'), 6, 'pasadas 24 horas vuelve a avisar');
select pg_temp.limpiar();
select is(pg_temp.aprobar(10, 24), 'aprobado', 'aprueba');
select pg_temp.aprobar(10, 24);
select is(pg_temp.avisos(10), 'costo_aprobado:v', 'avisa una vez al vendedor');
select is(pg_temp.vence(10, 'costo_aprobado'), pg_temp.hora(10) + interval '1 hour', 'hasta una hora después');
select is(pg_temp.tomar(), 1, 'vale mientras no lo pidió');
update moderacion.avisos_telefono set tomado_en = null;
update public.envios set estado = 'pedido' where orden_id = pg_temp.o(10);
select is(pg_temp.tomar(), 0, 'pedido el Yango ya no');

select pg_temp.limpiar();
select pg_temp.nueva(11);
select pg_temp.agendar(11, now() + interval '30 minutes', 'vendedor');
select pg_temp.avanzar(11, clock_timestamp());
select is(pg_temp.avisos(11), 'recordatorio:c,recordatorio:v', 'si paga el vendedor no hay aviso de aprobación');

-- ── Entrega, reclamo y resolución ───────────────────────────────────────────
select pg_temp.limpiar();
select pg_temp.nueva(20);
select pg_temp.agendar(20, now() - interval '1 minute', null, 'pickup');
select pg_temp.como(7401);
select is(pg_temp.cod(public.marcar_entregado(pg_temp.o(20))), 'entregado', 'marca entregado');
select pg_temp.como(7401);
select public.marcar_entregado(pg_temp.o(20));
select is(pg_temp.avisos(20), 'te_llego:c', 'pregunta una sola vez');
select is(pg_temp.vence(20, 'te_llego'), (select libera_en from public.entregas where orden_id = pg_temp.o(20)), '24 horas');
select is(pg_temp.tomar(), 1, 'sirve sin respuesta');
update moderacion.avisos_telefono set tomado_en = null;
select pg_temp.como(7402);
select public.confirmar_recepcion(pg_temp.o(20));
select is(pg_temp.tomar(), 0, 'ya respondida no se avisa');

select pg_temp.limpiar();
select pg_temp.nueva(21);
select pg_temp.agendar(21, now() - interval '1 minute', null, 'pickup');
select pg_temp.como(7402);
select public.informar_no_llego(pg_temp.o(21));
select pg_temp.como(7402);
select public.informar_no_llego(pg_temp.o(21));
select is(pg_temp.avisos(21), 'reclamo:v', 'avisa al vendedor una vez');
select is(pg_temp.vence(21, 'reclamo'), (select vendedor_vence_en from public.reclamos where orden_id = pg_temp.o(21)), 'hasta su plazo');
select is(pg_temp.tomar(), 1, 'reclamo abierto');
update moderacion.avisos_telefono set tomado_en = null;
select pg_temp.como(7406);
select is(pg_temp.cod(public.resolver_caso(pg_temp.o(21), 'pagar_vendedor', 'Revisado.')), 'true', 'resuelve');
select pg_temp.como(7406);
select public.resolver_caso(pg_temp.o(21), 'pagar_vendedor', 'Revisado.');
select is(pg_temp.avisos(21), 'reclamo:v,resuelto:c,resuelto:v', 'resuelto a los dos, una vez');
select ok(pg_temp.vence(21, 'resuelto') between clock_timestamp() + interval '23 hours 59 minutes'
  and clock_timestamp() + interval '24 hours', '24 horas');
select is(pg_temp.tomar(), 2, 'solo lo resuelto');
select is(pg_temp.estados(21, 'reclamo'), 'descartado:no_vigente', 'el reclamo cerrado no se avisa');

-- ── Sin envío y horario liberado ────────────────────────────────────────────
select pg_temp.limpiar();
select pg_temp.cotizable(30);
select pg_temp.limpiar();
select is(pg_temp.avanzar(30, pg_temp.hora(30)), true, 'sin costo no sale');
select is(pg_temp.avisos(30), 'sin_envio:c,sin_envio:v', 'avisa a los dos');
select pg_temp.avanzar(30, pg_temp.hora(30));
select is(pg_temp.cuantos(30, 'sin_envio'), 2, 'una vez');
select is(pg_temp.tomar(), 2, 'sirve mientras no haya otro horario');
update moderacion.avisos_telefono set tomado_en = null;
select pg_temp.agendar(30, now() + interval '5 hours');
select is(pg_temp.tomar(), 0, 'con horario nuevo ya no');

select pg_temp.limpiar();
select pg_temp.cotizable(31);
select pg_temp.limpiar();
update public.envios set estado = 'pedido', horario = now() - interval '1 minute' where orden_id = pg_temp.o(31);
select pg_temp.como(7401);
select is(pg_temp.cod(public.informar_envio_fallido(pg_temp.o(31), 'comprador')), 'coordinando', 'viaje fallido');
select pg_temp.como(7401);
select public.informar_envio_fallido(pg_temp.o(31), 'comprador');
select is(pg_temp.avisos(31), 'sin_envio:c', 'solo al comprador, una vez');
select ok(pg_temp.vence(31, 'sin_envio') between clock_timestamp() + interval '11 hours 59 minutes'
  and clock_timestamp() + interval '12 hours', '12 horas');

select pg_temp.limpiar();
select pg_temp.nueva(32);
select pg_temp.agendar(32, now() + interval '5 hours');
select is(pg_temp.avanzar(32, pg_temp.hora(32) + interval '2 hours'), true, 'tarea atrasada: libera');
select is(pg_temp.avisos(32), 'sin_envio:c,sin_envio:v', 'sin envío, a los dos');
select is(pg_temp.vence(32, 'sin_envio'), pg_temp.hora(32) + interval '14 hours', '12 horas desde la tarea');
select is(pg_temp.cuantos(32, 'horario_liberado'), 0, 'no es por falta de pago');

select pg_temp.limpiar();
select pg_temp.nueva(33, false);
select pg_temp.agendar(33, now() + interval '5 hours');
select is(pg_temp.avanzar(33, pg_temp.hora(33) - interval '1 hour'), true, 'sin pagar: libera');
select is(pg_temp.avisos(33), 'horario_liberado:c', 'solo al comprador, sin recordatorio');
select ok(pg_temp.vence(33, 'horario_liberado') = (select (datos->>'horario')::timestamptz from moderacion.avisos_telefono) + interval '11 hours', '12 horas');
update moderacion.avisos_telefono set vence_en = clock_timestamp() + interval '1 hour';
select is(pg_temp.tomar(), 1, 'sirve sin horario');
update moderacion.avisos_telefono set tomado_en = null;
select pg_temp.agendar(33, now() + interval '6 hours');
select is(pg_temp.tomar(), 0, 'con horario nuevo ya no');

-- ── Horario cambiado ────────────────────────────────────────────────────────
select pg_temp.limpiar();
select pg_temp.nueva(40);
update public.ordenes set estado = 'coordinando' where id = pg_temp.o(40);
select pg_temp.como(7402);
select public.elegir_horario(pg_temp.o(40), 'delivery', 'Calle Secreta 123', (select h from libres where n = 1));
select is(pg_temp.avisos(40), '-', 'elegir por primera vez no avisa');
create function pg_temp.cambiar(k int, n int, quien int) returns text language plpgsql as $$
begin
  perform pg_temp.como(quien);
  return pg_temp.cod(public.cambiar_horario(pg_temp.o(k), (select h from libres where libres.n = cambiar.n)));
end $$;
select pg_temp.cambiar(40, 2, 7402);
select is(pg_temp.avisos(40), 'horario_cambiado:v', 'a quien no lo cambió');
select pg_temp.cambiar(40, 2, 7402);
select is(pg_temp.cuantos(40, 'horario_cambiado'), 1, 'repetir no duplica');
select is(pg_temp.vence(40, 'horario_cambiado'), (select h from libres where n = 2), 'hasta el horario nuevo');
select pg_temp.cambiar(40, 3, 7401);
select is(pg_temp.avisos(40), 'horario_cambiado:c,horario_cambiado:v', 'al revés');
select is(pg_temp.tomar(), 1, 'solo el último horario');
select is((select datos->>'rol' from tomados), 'comprador', 'el vigente es para el comprador');
select pg_temp.cambiar(40, 2, 7402);
select is(pg_temp.cuantos(40, 'horario_cambiado'), 3, 'volver a un horario anterior vuelve a avisar');
select pg_temp.cambiar(40, 4, 7402);
select pg_temp.cambiar(40, 5, 7402);
select pg_temp.cambiar(40, 6, 7402);
select is(pg_temp.cuantos(40, 'horario_cambiado'), 5, 'como mucho 5 en 24 horas');
select pg_temp.limpiar();
select pg_temp.avanzar(40, pg_temp.hora(40) + interval '2 hours');
select is(pg_temp.cuantos(40, 'horario_cambiado'), 0, 'liberar no avisa cambio');

-- ── Tomar y cerrar ──────────────────────────────────────────────────────────
select pg_temp.nueva(50);
create function pg_temp.pendiente() returns void language plpgsql as $$
begin
  perform pg_temp.limpiar();
  perform moderacion.avisar(pg_temp.o(50), pg_temp.uid(7402), 'resuelto', 'prueba', '{"rol":"comprador"}',
    clock_timestamp() + interval '1 hour');
end $$;
select pg_temp.pendiente();
select is(pg_temp.tomar(0), 0, 'límite cero');
select is(pg_temp.tomar(), 1, 'toma');
select is(pg_temp.uno(), 'pendiente:1:-', 'cuenta el intento');
select is(pg_temp.tomar(), 0, 'tomado no se vuelve a tomar');
create temp table viejo as select id, token from tomados;
select pg_temp.abandonar();
select is(pg_temp.tomar(), 1, 'a los 5 minutos se retoma');
select is(public.cerrar_aviso_telefono((select id from viejo), (select token from viejo), 'enviado', null), false, 'token viejo');
select is(pg_temp.uno(), 'pendiente:2:-', 'no cambió nada');
select is(pg_temp.cerrar('reintentar', '20429'), true, 'reintentar');
select is(pg_temp.uno(), 'pendiente:2:20429', 'queda pendiente');
select is(pg_temp.tomar(), 1, 'y se toma enseguida');
select pg_temp.cerrar('reintentar', '500');
select is(pg_temp.uno(), 'fallido:3:500', 'al tercer intento se abandona');
select is(pg_temp.tomar(), 0, 'fallido no se toma');

select pg_temp.pendiente();
select pg_temp.tomar();
select pg_temp.cerrar('reintentar', 'sin_intento');
select is(pg_temp.uno(), 'pendiente:0:sin_intento', 'sin intento no cuenta');

select pg_temp.tomar();
select pg_temp.abandonar();
select pg_temp.tomar();
select pg_temp.abandonar();
select pg_temp.tomar();
select pg_temp.abandonar();
select is(pg_temp.tomar(), 0, 'tres tomas abandonadas');
select is(pg_temp.uno(), 'fallido:3:abandonado', 'fallido');

select pg_temp.pendiente();
select pg_temp.tomar();
select is(pg_temp.cerrar('enviado'), true, 'enviado');
select ok((select estado = 'enviado' and enviado_en is not null from moderacion.avisos_telefono), 'con fecha');
select is(pg_temp.cerrar('reintentar'), false, 'ya cerrado no cambia');
select pg_temp.pendiente();
select pg_temp.tomar();
select pg_temp.cerrar('rechazado', '21211');
select is(pg_temp.uno(), 'fallido:1:21211', 'rechazado no se reintenta');
select pg_temp.pendiente();
select pg_temp.tomar();
select is(pg_temp.cerrar('cualquiera'), false, 'resultado desconocido');

select pg_temp.pendiente();
update moderacion.avisos_telefono set vence_en = clock_timestamp();
select is(pg_temp.tomar(), 0, 'vencido no sale');
select is(pg_temp.uno(), 'descartado:0:vencido', 'se descarta');

select pg_temp.pendiente();
update auth.users set phone_confirmed_at = null where id = pg_temp.uid(7402);
select is(pg_temp.tomar(), 0, 'sin verificar no sale');
select is(pg_temp.uno(), 'descartado:0:sin_telefono', 'descartado');
update auth.users set phone_confirmed_at = now() where id = pg_temp.uid(7402);
select pg_temp.pendiente();
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(7402), 'baneada');
select is(pg_temp.tomar(), 0, 'restringida no recibe');
select is(pg_temp.uno(), 'descartado:0:sin_telefono', 'descartado');
delete from moderacion.cuentas where usuario_id = pg_temp.uid(7402);

-- ── Tarea por minuto ────────────────────────────────────────────────────────
select pg_temp.pendiente();
select lives_ok('select moderacion.despachar_avisos_telefono()', 'sin secretos no falla');
select is(pg_temp.pedidos(), 0::bigint, 'ni llama');
select vault.create_secret('http://web.invalid/api/avisos/telefono','avisos_telefono_url');
select vault.create_secret('secreto-de-prueba-de-32-caracteres!!','avisos_telefono_secret');
select moderacion.despachar_avisos_telefono();
select results_eq($$select method::text, url, headers->>'Authorization' from net.http_request_queue$$,
  $$values ('POST'::text, 'http://web.invalid/api/avisos/telefono'::text, 'Bearer secreto-de-prueba-de-32-caracteres!!'::text)$$,
  'con pendientes llama con el secreto');
delete from net.http_request_queue;
update moderacion.avisos_telefono set vence_en = clock_timestamp();
select moderacion.despachar_avisos_telefono();
select is(pg_temp.pedidos(), 0::bigint, 'solo vencidos: no llama');
update moderacion.avisos_telefono set created_at = clock_timestamp() - interval '29 days';
select moderacion.despachar_avisos_telefono();
select is((select count(*)::int from moderacion.avisos_telefono), 1, '29 días se conserva');
update moderacion.avisos_telefono set created_at = clock_timestamp() - interval '31 days';
delete from vault.secrets where name in ('avisos_telefono_url','avisos_telefono_secret');
select moderacion.despachar_avisos_telefono();
select is((select count(*)::int from moderacion.avisos_telefono), 0, 'más de 30 días se borra, aun sin secretos');

select * from finish();
rollback;
