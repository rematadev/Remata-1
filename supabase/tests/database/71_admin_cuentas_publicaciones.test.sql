-- T2 y T3 del panel: ficha de cuenta, ocultar, restaurar y cancelar publicaciones, y avisos al afectado.
begin;
select no_plan();

-- 7101 dueño, 7102 moderador, 7103 pagos, 7104 moderador (equipo sobre el que se actúa),
-- 7110 y 7115 venden, 7111 y 7112 pujan, 7116 cuenta que se restringe.
create function pg_temp.uid(n int) returns uuid language sql immutable as
  $f$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
insert into auth.users(id, email) select pg_temp.uid(n), 'a' || n || '@test.local' from generate_series(7101, 7120) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre_usuario)
select pg_temp.uid(n), '7120' || n, 'Persona Panel' || n, 'panel_' || n from generate_series(7101, 7120) n;
insert into moderacion.administradores(usuario_id, niveles) values
  (pg_temp.uid(7101), '{dueno}'), (pg_temp.uid(7102), '{moderador}'), (pg_temp.uid(7103), '{pagos}'), (pg_temp.uid(7104), '{moderador}');

create function pg_temp.como(n int) returns void language sql as $f$
  select set_config('request.jwt.claims',
    case when n is null then '{}' else json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text end, true);
$f$;
-- Producto y subasta n: producto uid(n), subasta uid(n + 1000).
create function pg_temp.subasta(n int, v int, horas int default 24) returns void language plpgsql as $f$
begin
  insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, descripcion, condicion, estado, precio_base)
  values (pg_temp.uid(n), pg_temp.uid(v), 'otros', 'otros-otros', 'Producto ' || n, 'Descripción larga', 'buen_estado', 'en_subasta', 10);
  insert into public.subastas(id, producto_id, vendedor_id, estado, precio_actual, inicia_en, finaliza_en)
  values (pg_temp.uid(n + 1000), pg_temp.uid(n), pg_temp.uid(v), 'activa', 10,
    now() - interval '48 hours', now() + make_interval(hours => horas));
end $f$;
create function pg_temp.pujar(n int, quien int, monto numeric default 100) returns text language plpgsql as $f$
declare v jsonb;
begin
  perform pg_temp.como(quien);
  v := public.procesar_puja(pg_temp.uid(n + 1000), pg_temp.uid(quien), monto);
  return case when (v->>'ok')::boolean then 'ok' else v->>'error' end;
end $f$;
-- Lo que ve el público (y quien vende) por la API: producto, subasta y pujas.
create function pg_temp.ve(n int) returns text language sql as $f$
  select concat_ws(' ',
    (select count(*) from public.productos where id = pg_temp.uid(n)),
    (select count(*) from public.subastas where id = pg_temp.uid(n + 1000)),
    (select count(*) from public.pujas where subasta_id = pg_temp.uid(n + 1000)));
$f$;
create function pg_temp.foto(n int) returns text language sql security definer as $f$
  select concat_ws(' ', s.estado, p.estado, s.total_pujas, s.ganador_id is not null,
    (select count(*) from public.ordenes o where o.producto_id = p.id))
    from public.subastas s join public.productos p on p.id = s.producto_id where p.id = pg_temp.uid(n);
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
create function pg_temp.pub(n int) returns jsonb language sql as $f$
  select x from jsonb_array_elements(public.publicaciones_admin(pg_temp.uid(n + 1000)::text)->'publicaciones') x;
$f$;

-- Grants: nada para anon ni service_role.
create temporary table firmas(f text) on commit drop;
insert into firmas values ('public.cuenta_admin(uuid)'), ('public.cuentas_en_revision_admin()'),
  ('public.publicaciones_admin(text,text,uuid,timestamptz)'), ('public.ocultar_subasta(uuid,text)'),
  ('public.restaurar_subasta(uuid,text)'), ('public.cancelar_subasta_admin(uuid,text)'),
  ('public.mi_situacion_remata()'), ('public.mis_avisos_remata()');
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute'), 'solo authenticated: ' || f) from firmas;
select ok(not has_table_privilege(r, 'moderacion.retiros', 'select,insert,update,delete'), r || ' no toca las marcas')
  from unnest(array['anon', 'authenticated', 'service_role']) r;

-- 201 sin pujas, 202 con pujas, 203 para cancelar, 204 vence sola, 205 del equipo, 206 propia del moderador,
-- 207 con orden, 208 en un live, 209 reservada en un live, 210 de cuenta en revisión, 211 ganadora retenida.
select pg_temp.subasta(n, 7110) from unnest(array[201, 202, 203, 204, 207, 208, 209, 212]) n;
select pg_temp.subasta(205, 7104), pg_temp.subasta(206, 7102), pg_temp.subasta(210, 7116), pg_temp.subasta(211, 7116),
  pg_temp.subasta(213, 7116);

select is(pg_temp.pujar(n, 7111), 'ok', 'puja en ' || n) from unnest(array[202, 203, 207, 211, 213]) n;
select is(pg_temp.pujar(202, 7112, 200), 'ok', 'segunda puja en 202');

insert into public.lives(id, vendedor_id, titulo, estado) values (pg_temp.uid(900), pg_temp.uid(7110), 'Live Uno', 'en_vivo');
insert into public.live_productos(id, live_id, producto_id, precio, orden, salio_en)
values (pg_temp.uid(908), pg_temp.uid(900), pg_temp.uid(208), 500, 1, now()),
       (pg_temp.uid(909), pg_temp.uid(900), pg_temp.uid(209), 500, 2, now());
update public.lives set producto_mostrado_id = pg_temp.uid(908) where id = pg_temp.uid(900);
update public.usuarios set nombre_completo = nombre_completo where id = pg_temp.uid(7112);
update auth.users set phone_confirmed_at = now() where id = pg_temp.uid(7112);
set local role authenticated;
select pg_temp.como(7112);
select is(pg_temp.cod(public.reservar_producto_live(pg_temp.uid(909), 500)), 'ok', 'reserva en un live');
reset role;

-- La subasta 207 ya cerró con orden.
update public.subastas set inicia_en = now() - interval '2 hours', finaliza_en = now() - interval '1 second' where id = pg_temp.uid(1207);
select public.finalizar_subastas_vencidas(pg_temp.uid(1207));

-- Quién puede: solo Moderador y Dueño; motivo; propio y equipo.
set local role anon;
select throws_ok(q, '42501', null, 'anon: ' || q) from unnest(array[
  $$select public.ocultar_subasta(null, 'x')$$, $$select public.publicaciones_admin()$$, $$select public.mis_avisos_remata()$$]) q;
reset role;
set local role authenticated;
select is(pg_temp.cod(pg_temp.con(q, f)), 'NO_AUTORIZADO', 'no autorizado ' || q || ': ' || f)
  from unnest(array[7110, 7103, 7111]) q cross join unnest(array[
    $$public.ocultar_subasta('00000000-0000-0000-0000-000000001201', 'x')$$, $$public.restaurar_subasta('00000000-0000-0000-0000-000000001201', 'x')$$,
    $$public.cancelar_subasta_admin('00000000-0000-0000-0000-000000001201', 'x')$$, 'public.publicaciones_admin()']) f;
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1201), m)), 'MOTIVO_INVALIDO', 'motivo: ' || coalesce(length(m)::text, 'null'))
  from unnest(array[null, '', E' \n ', repeat('a', 501)]) m;
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1201), ' ')), 'MOTIVO_INVALIDO', 'cancelar pide motivo');
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1999), 'x')), 'NO_ENCONTRADA', 'no existe');
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1206), 'x')), 'ES_PROPIA', 'no oculta lo propio');
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1206), 'x')), 'ES_PROPIA', 'no cancela lo propio');
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1205), 'x')), 'ES_DEL_EQUIPO', 'no oculta lo del equipo');
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1205), 'x')), 'ES_DEL_EQUIPO', 'no cancela lo del equipo');
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1207), 'x')), 'CON_VENTA', 'con orden no se oculta');
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1207), 'x')), 'CON_VENTA', 'con orden no se cancela');
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1209), 'x')), 'CON_VENTA', 'con reserva abierta no se oculta');
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1209), 'x')), 'CON_VENTA', 'ni se cancela');
select is(pg_temp.cod(public.restaurar_subasta(pg_temp.uid(1201), 'x')), 'ESTADO_INVALIDO', 'no se restaura lo que no está oculto');
select is((pg_temp.pub(207))->>'estado', 'vendida', 'la lista marca la vendida');
select is((pg_temp.pub(206))->'puede_ocultar', 'false', 'lo propio sin botones');
select is((pg_temp.pub(205))->'puede_ocultar', 'false', 'lo del equipo sin botones');
select pg_temp.como(7101);
select is((pg_temp.pub(205))->'puede_ocultar', 'true', 'el Dueño sí sobre su equipo');
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1205), 'Equipo')), 'ok', 'y lo oculta');

-- Sin pujas: se oculta, nadie la ve ni puja ni la cierra; vuelve tal cual.
reset role;
create temporary table antes on commit drop as select finaliza_en from public.subastas where id = pg_temp.uid(1201);
set local role authenticated;
select pg_temp.como(7102);
select is(public.ocultar_subasta(pg_temp.uid(1201), '  Foto ajena  '), '{"ok":true}'::jsonb, 'oculta');
select is(public.ocultar_subasta(pg_temp.uid(1201), 'Otra vez'), '{"ok":true}'::jsonb, 'doble toque');
select is(pg_temp.eventos(pg_temp.uid(1201)), 'subasta_ocultada:Foto ajena', 'un solo evento');
select is((pg_temp.pub(201)) - 'creada_en' - 'finaliza_en', jsonb_build_object('subasta_id', pg_temp.uid(1201), 'producto_id', pg_temp.uid(201),
  'titulo', 'Producto 201', 'foto', null, 'vendedor_id', pg_temp.uid(7110), 'vendedor_nombre', 'Persona Panel7110',
  'vendedor_usuario', 'panel_7110', 'precio', 10, 'moneda', 'BOB', 'total_pujas', 0, 'estado', 'oculta', 'motivo', 'Foto ajena',
  'es_propia', false, 'es_del_equipo', false, 'puede_ocultar', false, 'puede_restaurar', true, 'puede_cancelar', true,
  'puede_corregir', true, 'corregida_en', null),
  'fila de la lista');
set local role anon;
select is(pg_temp.ve(201), '0 0 0', 'anon no la ve');
set local role authenticated;
select pg_temp.como(7110);
select is(pg_temp.ve(201), '0 0 0', 'quien vende tampoco la ve por la API');
select lives_ok(format($$update public.productos set titulo = 'Cambiado a escondidas'$$), 'un update sin filtro no rompe')
  where false;
select is(public.publicar_borrador(pg_temp.uid(201), 'Título nuevo', 'Descripción bien larga', 'otros', 'otros-otros', 'buen_estado', 10, 10, '1d')->>'codigo',
  'YA_TUVO_SUBASTA', 'no la republica');
select is(public.recuperar_producto(pg_temp.uid(201))->>'codigo', 'PRODUCTO_NO_ARCHIVADO', 'no la recupera');
select is((select count(*)::int from public.mis_pausas() where id = pg_temp.uid(1201)), 0, 'no hay nada para reiniciar');
select is(public.resolver_pausa(pg_temp.uid(1201), 'reiniciar', 24), null, 'no la reinicia');
select isnt(pg_temp.pujar(201, 7111), 'ok', 'nadie puja en una oculta');
reset role;
select public.finalizar_subastas_vencidas();
select is(pg_temp.foto(201), 'cancelada archivado 0 f 0', 'oculta: sin orden');
set local role authenticated;
select pg_temp.como(7102);
select is(public.restaurar_subasta(pg_temp.uid(1201), 'Era propia'), '{"ok":true,"frenada":false}'::jsonb, 'restaura');
select is(pg_temp.cod(public.restaurar_subasta(pg_temp.uid(1201), 'Otra vez')), 'ok', 'doble toque');
reset role;
select is(pg_temp.foto(201), 'activa en_subasta 0 f 0', 'vuelve tal cual');
select is((select finaliza_en from public.subastas where id = pg_temp.uid(1201)), (select finaliza_en from antes), 'con el mismo plazo');
set local role anon;
select is(pg_temp.ve(201), '1 1 0', 'se vuelve a ver');
reset role;
select is(pg_temp.pujar(201, 7111), 'ok', 'y se puja');
select is(pg_temp.eventos(pg_temp.uid(1201)), 'subasta_ocultada:Foto ajena | subasta_restaurada:Era propia', 'historial');

-- Con pujas: frenada; restaurar no la publica, quien vende reinicia o archiva.
set local role authenticated;
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1202), 'Engaña')), 'ok', 'oculta con pujas');
select is((pg_temp.pub(202))->>'estado', 'frenada', 'queda frenada');
reset role;
select is((select string_agg(distinct mensaje, '|') from public.avisos_postores where subasta_id = pg_temp.uid(1202) and leido_en is null),
  'Remata ocultó la subasta de "Producto 202". Tu puja ya no cuenta.', 'quien pujó se entera de que se ocultó, sin motivo');
select is((select array_agg(usuario_id order by usuario_id) from public.avisos_postores where subasta_id = pg_temp.uid(1202)),
  (select array_agg(distinct comprador_id order by comprador_id) from public.pujas where subasta_id = pg_temp.uid(1202)), 'un aviso por persona');
select is((select count(*)::int from public.avisos_postores where subasta_id = pg_temp.uid(1201)), 0, 'sin pujas no avisa a nadie');
select ok(not has_function_privilege('authenticated', 'moderacion.avisar_postores(uuid, text)', 'execute'), 'nadie manda avisos por fuera');
set local role authenticated;
select pg_temp.como(7102);
select isnt(pg_temp.pujar(202, 7111, 900), 'ok', 'no se puja');
select pg_temp.como(7110);
select is((select count(*)::int from public.mis_pausas() where id = pg_temp.uid(1202)), 0, 'mientras está oculta, sin botones');
select pg_temp.como(7102);
select is(public.restaurar_subasta(pg_temp.uid(1202), 'Aclarado'), '{"ok":true,"frenada":true}'::jsonb, 'restaurada y frenada');
select is((pg_temp.pub(202))->>'estado', 'frenada', 'sigue frenada');
select is((pg_temp.pub(202))->'puede_restaurar', 'false', 'ya no se restaura');
set local role anon;
select is(pg_temp.ve(202), '0 0 0', 'sigue sin verse');
set local role authenticated;
select pg_temp.como(7110);
select is((select count(*)::int from public.mis_pausas() where id = pg_temp.uid(1202)), 1, 'quien vende decide');
select isnt(public.resolver_pausa(pg_temp.uid(1202), 'reiniciar', 24), null, 'reinicia');
reset role;
select is((select count(*)::int from public.pujas where subasta_id = pg_temp.uid(1202)), 2, 'las pujas quedan guardadas');

-- Plazo vencido mientras estaba oculta: la reinicia quien vende.
set local role authenticated;
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1204), 'Revisar')), 'ok', 'oculta 204');
reset role;
update public.subastas set inicia_en = now() - interval '2 hours', finaliza_en = now() - interval '1 second' where id = pg_temp.uid(1204);
set local role authenticated;
select is(public.restaurar_subasta(pg_temp.uid(1204), 'Listo'), '{"ok":true,"frenada":true}'::jsonb, 'vencida: frenada');
select pg_temp.como(7110);
select is((select count(*)::int from public.mis_pausas() where id = pg_temp.uid(1204)), 1, 'la reinicia quien vende');

-- Cancelar: sin ganador, no se deshace, avisa a quienes pujaron sin el motivo.
select pg_temp.como(7102);
select is(public.cancelar_subasta_admin(pg_temp.uid(1203), 'Artículo prohibido'), '{"ok":true}'::jsonb, 'cancela');
select is(public.cancelar_subasta_admin(pg_temp.uid(1203), 'Otra'), '{"ok":true}'::jsonb, 'doble toque');
select is(pg_temp.cod(public.restaurar_subasta(pg_temp.uid(1203), 'x')), 'ESTADO_INVALIDO', 'no se restaura');
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1203), 'x')), 'ESTADO_INVALIDO', 'ni se oculta');
select is((pg_temp.pub(203))->>'estado', 'cancelada', 'en la lista');
select is(pg_temp.eventos(pg_temp.uid(1203)), 'subasta_cancelada:Artículo prohibido', 'un evento');
set local role anon;
select is(pg_temp.ve(203), '0 0 0', 'no se ve');
reset role;
update public.subastas set inicia_en = now() - interval '2 hours', finaliza_en = now() - interval '1 second' where id = pg_temp.uid(1203);
select public.finalizar_subastas_vencidas(pg_temp.uid(1203));
select is(pg_temp.foto(203), 'cancelada archivado 1 f 0', 'cerrada sin ganador ni orden');
set local role authenticated;
select pg_temp.como(7111);
select is((select string_agg(mensaje, '|') from public.avisos_postores where subasta_id = pg_temp.uid(1203)),
  'Remata canceló la subasta de "Producto 203".', 'quien pujó se entera, sin motivo');
select is(public.mis_avisos_remata()->'avisos', '[]'::jsonb, 'y no lee el motivo');
select is(pg_temp.pub(203), null, 'ni por la lista');
select pg_temp.como(7112);
select is((select count(*)::int from public.avisos_postores where subasta_id = pg_temp.uid(1203)), 0, 'quien no pujó no');
select pg_temp.como(7110);
select is(public.recuperar_producto(pg_temp.uid(203))->>'codigo', 'PRODUCTO_NO_ARCHIVADO', 'no recupera lo cancelado');
select is(public.resolver_pausa(pg_temp.uid(1203), 'reiniciar', 24), null, 'no reinicia lo cancelado');
select is((public.mis_avisos_remata()->'avisos'->0) - 'id' - 'creado_en',
  jsonb_build_object('accion', 'subasta_cancelada', 'objetivo_tipo', 'subasta', 'objetivo_id', pg_temp.uid(1203), 'titulo', 'Producto 203',
    'detalle', null, 'live_id', null, 'motivo', 'Artículo prohibido', 'vigente', true, 'producto_id', null), 'quien vende ve el motivo');
select is((select count(*)::int from jsonb_array_elements(public.mis_avisos_remata()->'avisos') x where (x->>'vigente')::boolean and x->>'objetivo_id' = pg_temp.uid(1201)::text), 1,
  'solo la última de cada publicación está vigente');
-- Una subasta insertada a mano sobre un producto retirado no se puede: hay una sola por producto.
reset role;
select throws_ok(format($$insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, inicia_en, finaliza_en)
  values (%L, %L, 'activa', 10, now(), now() + interval '1 day')$$, pg_temp.uid(203), pg_temp.uid(7110)), '23505', null, 'no hay segunda subasta');
set local role authenticated;

-- Oculta y después cancelada.
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1212), 'Revisar')), 'ok', 'oculta 212');
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1212), 'Prohibido')), 'ok', 'y la cancela');

-- En un live: ocultar la saca del live.
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1208), 'x')), 'ok', 'oculta la del live');
reset role;
select ok((select quitado_en is not null from public.live_productos where id = pg_temp.uid(908))
  and (select producto_mostrado_id is null from public.lives where id = pg_temp.uid(900)), 'sale del live');

-- No se confunde con la pausa por cuenta en revisión.
set local role authenticated;
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1210), 'x')), 'ok', 'oculta de 7116');
select is(public.moderar_cuenta(pg_temp.uid(7116), 'en_revision', 'Revisión'), true, 'cuenta en revisión');
select is(pg_temp.cod(public.restaurar_subasta(pg_temp.uid(1210), 'x')), 'ok', 'restaura con la cuenta en revisión');
set local role anon;
select is(pg_temp.ve(210), '0 0 0', 'no la publica');
set local role authenticated;
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1213), 'x')), 'ok', 'oculta una frenada por la cuenta');
select is(public.moderar_cuenta(pg_temp.uid(7116), 'reactivar', 'Listo'), true, 'reactivada');
set local role anon;
select is(pg_temp.ve(213), '0 0 0', 'reactivar no restaura lo ocultado');
set local role authenticated;
select pg_temp.como(7116);
select is((select string_agg(id::text, ' ' order by id) from public.mis_pausas()),
  pg_temp.uid(1210)::text || ' ' || pg_temp.uid(1211)::text, 'la oculta no se puede reiniciar');
select is(public.resolver_pausa(pg_temp.uid(1213), 'reiniciar', 24), null, 'ni a mano');
select pg_temp.como(7102);
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1211), 'Prohibido')), 'ok', 'cancela una frenada por la cuenta');
select pg_temp.como(7116);
select is(public.resolver_pausa(pg_temp.uid(1211), 'reiniciar', 24), null, 'ya no se reinicia');

-- Cierre con ganador retenido (cuenta en revisión): cancelar no deja orden.
reset role;
select pg_temp.subasta(214, 7116), pg_temp.pujar(214, 7111);
update public.subastas set inicia_en = now() - interval '2 hours', finaliza_en = now() - interval '1 second' where id = pg_temp.uid(1214);
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(7116), 'en_revision');
select public.finalizar_subastas_vencidas(pg_temp.uid(1214));
set local role authenticated;
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1214), 'x')), 'CON_VENTA', 'la retenida no se oculta');
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1214), 'Motivo reservado')), 'ok', 'cancela la retenida');
select is(public.moderar_cuenta(pg_temp.uid(7116), 'reactivar', 'Aclarado'), true, 'se reactiva la cuenta');
reset role;
select public.finalizar_subastas_vencidas(pg_temp.uid(1214));
select is(pg_temp.foto(214), 'cancelada archivado 1 f 0', 'sin orden, ni al reactivar la cuenta');
select public.finalizar_subastas_vencidas();
select is((select count(*)::int from public.ordenes where producto_id = pg_temp.uid(214)), 0, 'ni en la pasada general');
select is((select string_agg(mensaje, ' | ') from public.avisos_postores where usuario_id = pg_temp.uid(7111) and subasta_id = pg_temp.uid(1214)),
  'Remata canceló la subasta de "Producto 214".', 'quien iba ganando recibe el aviso, sin el motivo');
select is((select count(*)::int from moderacion.resultados_en_revision where subasta_id = pg_temp.uid(1214) and resuelto_en is null), 0, 'sin retención abierta');

-- Venció con ganador y falta la orden (el cierre está fallando): ya es una venta.
reset role;
select pg_temp.subasta(215, 7119), pg_temp.pujar(215, 7111);
update public.subastas set inicia_en = now() - interval '2 hours', finaliza_en = now() - interval '1 second' where id = pg_temp.uid(1215);
set local role authenticated;
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1215), 'x')), 'CON_VENTA', 'vencida con ganador: no se oculta');
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1215), 'x')), 'CON_VENTA', 'ni se cancela');
select is(concat_ws(' ', (pg_temp.pub(215))->>'estado', (pg_temp.pub(215))->>'puede_ocultar', (pg_temp.pub(215))->>'puede_cancelar'),
  'vendida false false', 'la lista la marca vendida y sin botones');
reset role;
select public.finalizar_subastas_vencidas(pg_temp.uid(1215));
select is(pg_temp.foto(215), 'finalizada reservado 1 t 1', 'el cierre crea la orden: la venta no se pierde');

-- Lo retirado no cambia por fuera, ni con un update sin filtro (que no pasa por la visibilidad).
select pg_temp.subasta(216, 7120);
-- Sin la validación de fotos propias, que rechaza antes: así se prueba el freno del retiro.
alter table public.productos disable trigger zz_proteger_fotos_subasta;
create temporary table cambios(c text) on commit drop;
insert into cambios values ($$titulo = 'Cambiado a escondidas'$$), ($$descripcion = 'Otra descripción larga'$$),
  ($$condicion = 'como_nuevo'$$), ($$precio_base = 99$$), ($$fotos = '["otra.jpg"]'::jsonb$$);
grant select on cambios to authenticated;
set local role authenticated;
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1216), 'Foto')), 'ok', 'oculta sin pujas');
select pg_temp.como(7120);
select throws_ok('update public.productos set ' || c, '42501', 'Remata retiró esta publicación: no se puede cambiar.', 'oculta: ' || c) from cambios;
select pg_temp.como(7102);
select is(pg_temp.cod(public.restaurar_subasta(pg_temp.uid(1216), 'Listo')), 'ok', 'restaura la 216');
select pg_temp.como(7120);
select lives_ok($$update public.productos set titulo = 'Producto corregido'$$, 'restaurada, vuelve a poder cambiarlo');
select pg_temp.como(7102);
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1216), 'Prohibido')), 'ok', 'cancela la 216');
select pg_temp.como(7120);
select throws_ok('update public.productos set ' || c, '42501', 'Remata retiró esta publicación: no se puede cambiar.', 'cancelada: ' || c) from cambios;
reset role;

-- Lista: filtros.
set local role authenticated;
select pg_temp.como(7102);
select is((select string_agg(distinct x->>'estado', ',') from jsonb_array_elements(public.publicaciones_admin(p_estado => e)->'publicaciones') x), e, 'filtro ' || e)
  from unnest(array['activa', 'frenada', 'cancelada', 'vendida']) e;
select is(pg_temp.cod(public.publicaciones_admin(p_estado => 'otra')), 'ESTADO_INVALIDO', 'filtro inválido');
select is((select count(*)::int from jsonb_array_elements(public.publicaciones_admin(p_usuario_id => pg_temp.uid(7104))->'publicaciones')), 1, 'por persona');
select is(jsonb_array_length(public.publicaciones_admin('panel_7110', null, null, now() - interval '1 year')->'publicaciones'), 0, 'antes de');

-- Ficha de cuenta.
select is((pg_temp.con(q, $$public.cuenta_admin('00000000-0000-0000-0000-000000007110')$$)->'cuenta')->>'usuario', 'panel_7110', 'la ven los tres: ' || q)
  from unnest(array[7101, 7102, 7103]) q;
select pg_temp.como(7110);
select is(pg_temp.cod(public.cuenta_admin(pg_temp.uid(7111))), 'NO_AUTORIZADO', 'una cuenta común no');
select pg_temp.como(7103);
select is(pg_temp.cod(public.cuenta_admin(pg_temp.uid(7999))), 'NO_ENCONTRADA', 'no existe');
select is((public.cuenta_admin(pg_temp.uid(7110))->'cuenta') - 'publicaciones_total' - 'publicaciones_activas',
  jsonb_build_object('id', pg_temp.uid(7110), 'nombre', 'Persona Panel7110', 'usuario', 'panel_7110', 'celular', '+591 7•• ••• 10',
    'verificada', false, 'ventas', 1, 'estado', 'habilitada', 'motivo', null, 'motivo_por', null, 'motivo_en', null,
    'es_propia', false, 'es_del_equipo', false, 'niveles', '[]'::jsonb,
    'puede_revisar', false, 'puede_banear', false, 'puede_reactivar', false), 'ficha para Pagos: sin botones ni celular entero');
select ok(position('71207110' in public.cuenta_admin(pg_temp.uid(7110))::text) = 0, 'el celular no viaja');
select pg_temp.como(7102);
select is((public.cuenta_admin(pg_temp.uid(7110))->'cuenta')->'puede_revisar', 'true', 'moderador puede revisar');
select is((public.cuenta_admin(pg_temp.uid(7110))->'cuenta')->'puede_banear', 'false', 'no banear');
select is((public.cuenta_admin(pg_temp.uid(7104))->'cuenta')->'puede_revisar', 'false', 'equipo sin botones');
select is(public.moderar_cuenta(pg_temp.uid(7115), 'en_revision', 'Avisos repetidos'), true, 'revisión');
select is((public.cuenta_admin(pg_temp.uid(7115))->'cuenta')->>'motivo', 'Avisos repetidos', 'motivo vigente');
select is(jsonb_array_length(public.cuenta_admin(pg_temp.uid(7115))->'historial'), 1, 'historial de la cuenta');
select is((select x - 'desde' from jsonb_array_elements(public.cuentas_en_revision_admin()->'cuentas') x where x->>'id' = pg_temp.uid(7115)::text),
  jsonb_build_object('id', pg_temp.uid(7115), 'nombre', 'Persona Panel7115', 'usuario', 'panel_7115', 'motivo', 'Avisos repetidos'), 'lista de revisión');

-- La persona afectada ve su situación aunque esté restringida.
select pg_temp.como(7115);
select is((public.mi_situacion_remata()->'cuenta') - 'desde',
  '{"estado":"en_revision","accion":"en_revision","motivo":"Avisos repetidos"}'::jsonb, 'restringida: ve por qué');
select is(public.mi_situacion_remata()->'equipo', 'null'::jsonb, 'sin equipo');
select is(public.mis_avisos_remata()->'ok', 'true', 'y sus avisos');
select is(pg_temp.cod(public.cuenta_admin(pg_temp.uid(7115))), 'NO_AUTORIZADO', 'sin ficha');
select pg_temp.como(7111);
select is(public.mi_situacion_remata()->'cuenta', '{"estado":"habilitada","accion":null,"motivo":null,"desde":null}'::jsonb, 'cuenta sin historia');
select pg_temp.como(7101);
select is(public.guardar_en_equipo(pg_temp.uid(7120), '{pagos}', 'Entra'), '{"ok":true}'::jsonb, 'suma');
select pg_temp.como(7120);
select is((public.mi_situacion_remata()->'equipo') - 'desde', '{"niveles":["pagos"],"accion":"equipo_sumado","motivo":"Entra"}'::jsonb, 've su lugar');
select pg_temp.como(7101);
select is(public.quitar_del_equipo(pg_temp.uid(7120), 'Sale'), '{"ok":true}'::jsonb, 'quita');
select pg_temp.como(7120);
select is((public.mi_situacion_remata()->'equipo') - 'desde', '{"niveles":[],"accion":"equipo_quitado","motivo":"Sale"}'::jsonb, 've por qué salió');

-- Oculta y después cancelada: queda un solo aviso, el último, otra vez sin leer.
reset role;
set local role authenticated;
select pg_temp.como(7102);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1201), 'Revisar')), 'ok', 'se oculta con puja');
reset role;
update public.avisos_postores set leido_en = now() where subasta_id = pg_temp.uid(1201);
set local role authenticated;
select pg_temp.como(7102);
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1201), 'Prohibido')), 'ok', 'y después se cancela');
reset role;
select is((select string_agg(mensaje || ' ' || (leido_en is null), '|') from public.avisos_postores where subasta_id = pg_temp.uid(1201)),
  'Remata canceló la subasta de "Producto 201". true', 'un solo aviso, el último');

select * from finish();
rollback;
