-- T4 y T5 del panel: lives, pendientes, historial y privacidad del motivo.
begin;
select no_plan();

-- 7201 dueño, 7202 moderador, 7203 pagos, 7204 moderador (equipo), 7210 vende, 7211 escribe y compra,
-- 7212 modera el live por elección de quien vende.
create function pg_temp.uid(n int) returns uuid language sql immutable as
  $f$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
insert into auth.users(id, email, phone_confirmed_at) select pg_temp.uid(n), 'l' || n || '@test.local', now() from generate_series(7201, 7215) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre_usuario)
select pg_temp.uid(n), '7220' || n, 'Persona Live' || n, 'live_' || n from generate_series(7201, 7215) n;
insert into moderacion.administradores(usuario_id, niveles) values
  (pg_temp.uid(7201), '{dueno}'), (pg_temp.uid(7202), '{moderador}'), (pg_temp.uid(7203), '{pagos}'), (pg_temp.uid(7204), '{moderador}');
create function pg_temp.como(n int) returns void language sql as $f$
  select set_config('request.jwt.claims',
    case when n is null then '{}' else json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text end, true);
$f$;
create function pg_temp.con(n int, consulta text) returns jsonb language plpgsql as $f$
declare v jsonb;
begin
  perform pg_temp.como(n);
  execute 'select ' || consulta into v;
  return v;
end $f$;
create function pg_temp.cod(v jsonb) returns text language sql immutable as
  $f$ select case when (v->>'ok')::boolean then 'ok' else v->>'codigo' end $f$;
create function pg_temp.eventos(p_id uuid) returns text language sql security definer as $f$
  select coalesce(string_agg(accion || ':' || motivo, ' | ' order by e.id), '') from moderacion.eventos e where objetivo_id = p_id;
$f$;

create temporary table firmas(f text) on commit drop;
insert into firmas values ('public.cortar_live_admin(uuid,text)'), ('public.ocultar_mensaje_live_admin(uuid,text)'),
  ('public.sacar_producto_live_admin(uuid,text)'), ('public.puede_moderar_live(uuid)'), ('public.pendientes_admin()'),
  ('public.historial_admin(uuid,text,timestamptz,timestamptz,bigint)'), ('public.personas_historial_admin()');
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute'), 'solo authenticated: ' || f) from firmas;
select is((select count(*)::int from pg_proc where proname = 'historial_admin'), 1, 'una sola historial_admin');

insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
select pg_temp.uid(n), pg_temp.uid(7210), 'otros', 'otros-otros', 'Producto ' || n, 'buen_estado', 'borrador', 10 from generate_series(301, 303) n;
-- 900 en vivo de 7210, 901 del equipo, 902 del moderador, 903 preparando, 904 finalizado por quien vende.
insert into public.lives(id, vendedor_id, titulo, estado) values
  (pg_temp.uid(900), pg_temp.uid(7210), 'Live Uno', 'en_vivo'), (pg_temp.uid(901), pg_temp.uid(7204), 'Del equipo', 'en_vivo'),
  (pg_temp.uid(902), pg_temp.uid(7202), 'Propio', 'en_vivo'), (pg_temp.uid(903), pg_temp.uid(7215), 'En armado', 'preparando'),
  (pg_temp.uid(904), pg_temp.uid(7214), 'Terminado', 'finalizado');
insert into public.live_productos(id, live_id, producto_id, precio, orden, salio_en)
select pg_temp.uid(n + 100), pg_temp.uid(900), pg_temp.uid(n), 50, n, now() from generate_series(301, 303) n;
update public.lives set producto_mostrado_id = pg_temp.uid(401) where id = pg_temp.uid(900);
insert into public.live_moderadores(live_id, usuario_id, puede_chat, puede_productos, puede_vendido)
values (pg_temp.uid(900), pg_temp.uid(7212), true, true, true);
insert into public.live_mensajes(id, live_id, usuario_id, autor_nombre, texto) values
  (pg_temp.uid(500), pg_temp.uid(900), pg_temp.uid(7211), 'Nico', 'Vendo por fuera'),
  (pg_temp.uid(501), pg_temp.uid(900), pg_temp.uid(7204), 'Equipo', 'Hola'),
  (pg_temp.uid(502), pg_temp.uid(900), pg_temp.uid(7202), 'Moderador', 'Hola'),
  (pg_temp.uid(503), pg_temp.uid(900), pg_temp.uid(7211), 'Nico', 'Otro'),
  (pg_temp.uid(504), pg_temp.uid(901), pg_temp.uid(7211), 'Nico', 'En el del equipo'),
  (pg_temp.uid(505), pg_temp.uid(902), pg_temp.uid(7211), 'Nico', 'En el propio');

set local role anon;
select throws_ok(q, '42501', null, 'anon: ' || q) from unnest(array[
  $$select public.cortar_live_admin(null, 'x')$$, 'select public.pendientes_admin()', 'select public.historial_admin()']) q;
set local role authenticated;
select is(pg_temp.cod(pg_temp.con(q, f)), 'NO_AUTORIZADO', 'no autorizado ' || q || ': ' || f)
  from unnest(array[7210, 7203, 7212]) q cross join unnest(array[
    $$public.cortar_live_admin('00000000-0000-0000-0000-000000000900', 'x')$$, $$public.ocultar_mensaje_live_admin('00000000-0000-0000-0000-000000000500', 'x')$$,
    $$public.sacar_producto_live_admin('00000000-0000-0000-0000-000000000401', 'x')$$]) f;
-- Ser moderador de Remata no da permisos del moderador del vendedor, ni al revés.
select pg_temp.como(7202);
select is(pg_temp.cod(public.ocultar_mensaje_live(pg_temp.uid(500))), 'MENSAJE_NO_ENCONTRADO', 'Remata no es moderador del vendedor');
select is(pg_temp.cod(public.quitar_producto_live(pg_temp.uid(401))), 'PRODUCTO_NO_ENCONTRADO', 'ni maneja la lista');
select pg_temp.como(7212);
select is(public.puede_moderar_live(pg_temp.uid(900)), false, 'el del vendedor no modera como Remata');

select pg_temp.como(7202);
select is(public.puede_moderar_live(pg_temp.uid(900)), true, 'puede');
select is(public.puede_moderar_live(pg_temp.uid(901)), false, 'no sobre el equipo');
select is(public.puede_moderar_live(pg_temp.uid(902)), false, 'ni lo propio');
select is(pg_temp.cod(public.cortar_live_admin(pg_temp.uid(900), ' ')), 'MOTIVO_INVALIDO', 'motivo: cortar');
select is(pg_temp.cod(public.ocultar_mensaje_live_admin(pg_temp.uid(500), null)), 'MOTIVO_INVALIDO', 'motivo: mensaje');
select is(pg_temp.cod(public.sacar_producto_live_admin(pg_temp.uid(401), repeat('a', 501))), 'MOTIVO_INVALIDO', 'motivo: producto');
select is(pg_temp.cod(public.cortar_live_admin(pg_temp.uid(999), 'x')), 'NO_ENCONTRADA', 'live que no existe');
select is(pg_temp.cod(public.ocultar_mensaje_live_admin(pg_temp.uid(999), 'x')), 'NO_ENCONTRADA', 'mensaje que no existe');
select is(pg_temp.cod(public.sacar_producto_live_admin(pg_temp.uid(999), 'x')), 'NO_ENCONTRADA', 'producto que no existe');
select is(pg_temp.cod(public.cortar_live_admin(pg_temp.uid(902), 'x')), 'ES_PROPIA', 'no corta el propio');
select is(pg_temp.cod(public.cortar_live_admin(pg_temp.uid(901), 'x')), 'ES_DEL_EQUIPO', 'ni el del equipo');
select is(pg_temp.cod(public.ocultar_mensaje_live_admin(pg_temp.uid(501), 'x')), 'ES_DEL_EQUIPO', 'ni un mensaje del equipo');
select is(pg_temp.cod(public.ocultar_mensaje_live_admin(pg_temp.uid(502), 'x')), 'ES_PROPIA', 'ni el propio');
select is(pg_temp.cod(public.ocultar_mensaje_live_admin(pg_temp.uid(504), 'x')), 'ES_DEL_EQUIPO', 'ni en el live de alguien del equipo');
select is(pg_temp.cod(public.ocultar_mensaje_live_admin(pg_temp.uid(505), 'x')), 'ES_PROPIA', 'ni en el propio live');
select is(pg_temp.cod(public.cortar_live_admin(pg_temp.uid(904), 'x')), 'ESTADO_INVALIDO', 'ya había terminado');

-- Mensaje.
select is(public.ocultar_mensaje_live_admin(pg_temp.uid(500), 'Venta por fuera'), '{"ok":true}'::jsonb, 'oculta el mensaje');
select is(public.ocultar_mensaje_live_admin(pg_temp.uid(500), 'Otra'), '{"ok":true}'::jsonb, 'doble toque');
select is(pg_temp.eventos(pg_temp.uid(500)), 'mensaje_ocultado:Venta por fuera', 'un evento');
set local role anon;
select is((select count(*)::int from public.live_mensajes where id = pg_temp.uid(500)), 0, 'no lo ve nadie');
select is((select mensajes_ocultos from public.lives where id = pg_temp.uid(900)), array[pg_temp.uid(500)], 'aviso en vivo');
set local role authenticated;
select pg_temp.como(7211);
select is((public.mis_avisos_remata()->'avisos'->0) - 'id' - 'creado_en', jsonb_build_object('accion', 'mensaje_ocultado', 'objetivo_tipo', 'mensaje',
  'objetivo_id', pg_temp.uid(500), 'titulo', 'Live Uno', 'detalle', 'Vendo por fuera', 'live_id', pg_temp.uid(900),
  'motivo', 'Venta por fuera', 'vigente', true, 'producto_id', null), 'el autor ve el motivo');
select pg_temp.como(7210);
select is(public.mis_avisos_remata()->'avisos', '[]'::jsonb, 'quien vende no ve el motivo del mensaje');

-- Producto.
select pg_temp.como(7202);
select is(public.sacar_producto_live_admin(pg_temp.uid(401), 'Perfume abierto'), '{"ok":true}'::jsonb, 'saca');
select is(public.sacar_producto_live_admin(pg_temp.uid(401), 'Otra'), '{"ok":true}'::jsonb, 'doble toque');
select is(pg_temp.eventos(pg_temp.uid(401)), 'producto_sacado:Perfume abierto', 'un evento');
reset role;
select ok((select quitado_en is not null from public.live_productos where id = pg_temp.uid(401))
  and (select producto_mostrado_id is null from public.lives where id = pg_temp.uid(900)), 'sale de pantalla y lista');
set local role authenticated;
select is(pg_temp.cod(pg_temp.con(q, $$public.agregar_producto_live('00000000-0000-0000-0000-000000000900', '00000000-0000-0000-0000-000000000301', 50)$$)), 'PRODUCTO_RETIRADO', 'no se vuelve a agregar: ' || q)
  from unnest(array[7210, 7212]) q;
select pg_temp.como(7210);
select is((select count(*)::int from jsonb_array_elements(public.listar_catalogo_moderacion_live(pg_temp.uid(900))->'productos') x
  where x->>'producto_id' = pg_temp.uid(301)::text), 0, 'ni se ofrece');
select pg_temp.como(7211);
select is(pg_temp.cod(public.reservar_producto_live(pg_temp.uid(402), 50)), 'ok', 'reserva otro');
select pg_temp.como(7202);
select is(pg_temp.cod(public.sacar_producto_live_admin(pg_temp.uid(402), 'x')), 'CON_VENTA', 'lo reservado sigue');

-- Cortar.
select is(public.cortar_live_admin(pg_temp.uid(900), 'Producto prohibido'), '{"ok":true}'::jsonb, 'corta');
select is(public.cortar_live_admin(pg_temp.uid(900), 'Otra'), '{"ok":true}'::jsonb, 'doble toque');
select is(pg_temp.eventos(pg_temp.uid(900)), 'live_cortado:Producto prohibido', 'un evento');
select is(pg_temp.cod(public.sacar_producto_live_admin(pg_temp.uid(403), 'x')), 'ESTADO_INVALIDO', 'ya no se saca nada');
select is(pg_temp.cod(public.cortar_live_admin(pg_temp.uid(903), 'Armado')), 'ok', 'corta uno en preparación');
reset role;
select is((select estado::text from public.lives where id = pg_temp.uid(900)), 'finalizado', 'terminado');
select is((select estado::text from public.live_reservas where live_id = pg_temp.uid(900)), 'abierta', 'la reserva sigue');
set local role authenticated;
select pg_temp.como(7210);
select is(pg_temp.cod(public.iniciar_live(pg_temp.uid(900))), 'ESTADO_LIVE', 'no se reabre');
select is(public.mis_avisos_remata()->'avisos'->0->>'motivo', 'Producto prohibido', 'quien vende ve el motivo');
select is((select string_agg(x->>'accion', ' ' order by x->>'accion') from jsonb_array_elements(public.mis_avisos_remata()->'avisos') x),
  'live_cortado producto_sacado', 'sus avisos');
select is((select x->>'producto_id' from jsonb_array_elements(public.mis_avisos_remata()->'avisos') x where x->>'accion' = 'producto_sacado'),
  pg_temp.uid(301)::text, 'el aviso dice qué producto salió');
select is((public.confirmar_pago_reserva((select id from public.live_reservas where live_id = pg_temp.uid(900))))->'ok', 'true', 'la venta se completa');
select pg_temp.como(7212);
select is(public.mis_avisos_remata()->'avisos', '[]'::jsonb, 'un tercero no ve motivos');
select throws_ok('select * from moderacion.eventos', '42501', null, 'ni por la tabla');
select pg_temp.como(7201);
select is(pg_temp.cod(public.cortar_live_admin(pg_temp.uid(901), 'Equipo')), 'ok', 'el Dueño sí sobre su equipo');

-- Pendientes: cada quien los suyos, con el mismo criterio que las listas.
reset role;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(7213), 'en_revision'), (pg_temp.uid(7214), 'baneada');
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
values (pg_temp.uid(310), pg_temp.uid(7215), 'otros', 'otros-otros', 'Con falla', 'buen_estado', 'en_subasta', 10);
insert into public.subastas(id, producto_id, vendedor_id, estado, precio_actual, inicia_en, finaliza_en)
values (pg_temp.uid(1310), pg_temp.uid(310), pg_temp.uid(7215), 'activa', 10, now() - interval '2 hours', now() - interval '1 hour');
insert into moderacion.cierres_fallidos values (pg_temp.uid(1310), 'P0001', null, 1, now(), now() + interval '1 hour');
insert into moderacion.verificaciones(usuario_id, nombre, apellido, nombre_completo, estado)
values (pg_temp.uid(7215), 'A', 'B', 'A B', 'en_revision');
set local session_replication_role = replica;
insert into public.qr_vendedor(id, vendedor_id, imagen_path, contenido, vence_en, de_otra_persona, estado, enviado_en)
values (pg_temp.uid(910), pg_temp.uid(7215), 'p910', 'c910', current_date + 100, false, 'en_revision', now() - interval '5 hours');
set local session_replication_role = origin;
set local role authenticated;
create function pg_temp.pend(n int) returns text language plpgsql as $f$
begin
  perform pg_temp.como(n);
  return (select string_agg(key, ' ' order by key) from jsonb_object_keys(public.pendientes_admin()) key);
end $f$;
select is(pg_temp.pend(7201), 'apelaciones casos cierres_fallidos cuentas_en_revision denuncias identidades ok qr tiendas', 'Dueño: todo');
select is(pg_temp.pend(7202), 'apelaciones cierres_fallidos cuentas_en_revision denuncias ok tiendas', 'Moderador');
select is(pg_temp.pend(7203), 'casos identidades ok qr', 'Pagos');
select is(pg_temp.cod(public.pendientes_admin()), 'ok', 'responde');
select pg_temp.como(7210);
select is(pg_temp.cod(public.pendientes_admin()), 'NO_AUTORIZADO', 'una cuenta común no');
select pg_temp.como(7201);
select is((public.pendientes_admin()->'casos'->>'total')::int, jsonb_array_length(public.casos_remata()->'casos'), 'casos como la lista');
select is((public.pendientes_admin()->'qr'->>'total')::int, jsonb_array_length(public.qr_por_comprobar()->'qrs'), 'QR como la lista');
select isnt(public.pendientes_admin()->'qr'->>'desde', null, 'el más viejo');
select is((public.pendientes_admin()->'identidades'->>'total')::int, jsonb_array_length(public.verificaciones_admin('en_revision')->'verificaciones'), 'identidades como la lista');
select is((public.pendientes_admin()->>'cuentas_en_revision')::int, jsonb_array_length(public.cuentas_en_revision_admin()->'cuentas'), 'cuentas como la lista');
select is((public.pendientes_admin()->>'cierres_fallidos')::int, jsonb_array_length(public.listar_cierres_fallidos_admin()->'cierres'), 'cierres como la lista');

-- Historial: filtros, paginado y lo que ve cada nivel.
reset role;
insert into moderacion.eventos(actor_id, objetivo_id, objetivo_tipo, accion, motivo, creado_en)
values (pg_temp.uid(7203), pg_temp.uid(7777), 'pago', 'devuelto', 'Plata', now() - interval '3 days');
set local role authenticated;
select pg_temp.como(7202);
select is((select count(*)::int from public.historial_admin() where objetivo_tipo = 'pago'), 0, 'el moderador no ve pagos');
select is((select string_agg(distinct objetivo_tipo, ' ' order by objetivo_tipo) from public.historial_admin()), 'live live_producto mensaje', 've contenido');
select is((select count(*)::int from public.historial_admin(p_persona => pg_temp.uid(7201))), 1, 'por persona');
select is((select sobre from public.historial_admin(p_accion => 'mensaje_ocultado')), 'Live Uno', 'por acción, con sobre qué');
select is((select actor_nombre from public.historial_admin(p_accion => 'mensaje_ocultado')), 'Persona Live7202', 'y quién');
select is((select count(*)::int from public.historial_admin(p_desde => now() + interval '1 hour')), 0, 'desde');
select is((select count(*)::int from public.historial_admin(p_hasta => now() - interval '1 hour')), 0, 'hasta');
select is((select count(*)::int from public.historial_admin(p_antes_de => (select min(id) from public.historial_admin()))), 0, 'antes del primero no hay nada');
select is((select count(*)::int from public.historial_admin(p_antes_de => (select max(id) from public.historial_admin()))),
  (select count(*)::int - 1 from public.historial_admin()), 'antes del último');
select is((select count(*)::int from jsonb_array_elements(public.personas_historial_admin()->'personas') x where x->>'id' = pg_temp.uid(7203)::text), 0,
  'el moderador no ve a quien solo hizo pagos');
select pg_temp.como(7203);
select is((select count(*)::int from public.historial_admin(p_desde => now() - interval '4 days', p_hasta => now() - interval '2 days')), 1, 'pagos ve pagos');
select pg_temp.como(7210);
select is((select count(*)::int from public.historial_admin()), 0, 'una cuenta común no');
select is(pg_temp.cod(public.personas_historial_admin()), 'NO_AUTORIZADO', 'ni las personas');

select * from finish();
rollback;
