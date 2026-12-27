-- Los avisos por teléfono: qué se anota, a quién, hasta cuándo sirve y cómo se toma y se cierra.
-- Todo se arma relativo al reloj o con la hora inyectada: no depende de la instalación ni de la hora del día.
begin;
select no_plan();

delete from vault.secrets where name in ('avisos_telefono_url','avisos_telefono_secret');
delete from net.http_request_queue;
delete from moderacion.avisos_telefono;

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
-- Punto elegido que ya terminó.
create function pg_temp.agendar(k int) returns void language sql as $$
  insert into public.coordinacion_entrega(orden_id, forma, horario, horario_fin, lugar, propuesto_por)
  values (pg_temp.o(k), 'punto', now() - interval '2 hours', now() - interval '1 hour', 'Calle Secreta 123', pg_temp.uid(7402));
$$;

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
   and p.proname in ('avisar', 'aviso_vigente', 'despachar_avisos_telefono', 'avisar_entrega',
     'avisar_reclamo', 'avisar_resolucion', 'avisar_cambio_horario');
select is((select count(*)::int from pg_proc where pronamespace = 'moderacion'::regnamespace
   and proname in ('avisar', 'aviso_vigente', 'despachar_avisos_telefono')), 3, 'las internas existen');
select is((select count(*)::int from cron.job where jobname = 'avisos-telefono' and schedule = '* * * * *'), 1, 'cron cada minuto');

select pg_temp.nueva(1);
-- ── Tipos ───────────────────────────────────────────────────────────────────
select throws_ok(format($$insert into moderacion.avisos_telefono(orden_id, destinatario_id, tipo, clave, datos, vence_en)
  values (%L, %L, %L, %L, '{}', now())$$, pg_temp.o(1), pg_temp.uid(7402), t, t), '23514', null, 'tipo retirado: ' || t)
  from unnest(array['costo','costo_aprobado','sin_envio','horario_liberado']) t;

-- ── Entrega, reclamo y resolución ───────────────────────────────────────────
select pg_temp.limpiar();
select pg_temp.nueva(20);
select pg_temp.agendar(20);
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
select pg_temp.agendar(21);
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
