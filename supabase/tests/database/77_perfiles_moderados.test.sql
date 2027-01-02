-- Perfiles y tiendas: quitar foto, corregir nombre, ocultar tienda y calificaciones; bloqueos, lecturas y limpieza.
begin;
select no_plan();

-- 7701 dueño, 7702 moderador, 7703 pagos, 7704 otro moderador; 7710 vende, 7711 y 7712 califican, 7713 sin nada.
create function pg_temp.uid(n int) returns uuid language sql immutable as
  $f$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
create function pg_temp.foto(n int) returns text language sql immutable as $f$ select pg_temp.uid(n) || '.jpg' $f$;
insert into auth.users(id, email, phone_confirmed_at) select pg_temp.uid(n), 'pm' || n || '@test.local', now() from generate_series(7701, 7715) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre_usuario)
select pg_temp.uid(n), '7370' || n, 'Persona ' || n, 'perf_' || n from generate_series(7701, 7714) n;
update public.usuarios set nombre = 'Grosero', apellido = 'Total' where id = pg_temp.uid(7710);
insert into moderacion.administradores(usuario_id, niveles) values
  (pg_temp.uid(7701), '{dueno}'), (pg_temp.uid(7702), '{moderador}'), (pg_temp.uid(7703), '{pagos}'), (pg_temp.uid(7704), '{moderador}');
insert into storage.objects(bucket_id, name, owner_id, created_at)
select 'fotos-perfil', pg_temp.foto(f), pg_temp.uid(u)::text, now() - interval '2 days'
  from (values (801, 7710), (802, 7710), (803, 7711), (804, 7702)) v(f, u);
update public.usuarios set foto_perfil = pg_temp.foto(801) where id = pg_temp.uid(7710);
update public.usuarios set foto_perfil = pg_temp.foto(804) where id = pg_temp.uid(7702);
insert into public.tiendas(id, usuario_id, slug) values
  (pg_temp.uid(870), pg_temp.uid(7710), 'fea-tienda'), (pg_temp.uid(871), pg_temp.uid(7702), 'del-equipo');
insert into public.lives(id, vendedor_id, titulo, estado) values (pg_temp.uid(970), pg_temp.uid(7712), 'Live', 'en_vivo');
insert into public.live_mensajes(id, live_id, usuario_id, autor_nombre, autor_foto, texto)
values (pg_temp.uid(700), pg_temp.uid(970), pg_temp.uid(7710), 'Grosero T.', pg_temp.foto(801), 'hola');
insert into public.calificaciones(id, orden_id, autor_id, destinatario_id, puntaje, comentario, created_at) values
  (pg_temp.uid(880), 'o1', pg_temp.uid(7711), pg_temp.uid(7710), 1, 'Un desastre', now() - interval '3 hours'),
  (pg_temp.uid(881), 'o2', pg_temp.uid(7712), pg_temp.uid(7710), 5, 'Muy bien', now() - interval '2 hours'),
  (pg_temp.uid(882), 'o3', pg_temp.uid(7713), pg_temp.uid(7710), 3, null, now() - interval '1 hour'),
  (pg_temp.uid(883), 'o4', pg_temp.uid(7711), pg_temp.uid(7702), 2, 'Sobre el moderador', now()),
  (pg_temp.uid(884), 'o5', pg_temp.uid(7704), pg_temp.uid(7712), 2, 'Del equipo', now());

create function pg_temp.como(n int) returns void language sql as $f$
  select set_config('request.jwt.claims',
    case when n is null then '{}' else json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text end, true);
$f$;
create function pg_temp.cod(v jsonb) returns text language sql immutable as
  $f$ select case when (v->>'ok')::boolean then 'ok' else v->>'codigo' end $f$;
create function pg_temp.qf(quien int, u int, m text default 'Foto indebida') returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.quitar_foto_perfil_admin(pg_temp.uid(u), m)); end $f$;
create function pg_temp.cn(quien int, u int, n text, a text, m text default 'Insulto en el nombre') returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.corregir_nombre_admin(pg_temp.uid(u), n, a, m)); end $f$;
create function pg_temp.ot(quien int, u int, m text default 'Nombre ofensivo') returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.ocultar_tienda_admin(pg_temp.uid(u), m)); end $f$;
create function pg_temp.mt(quien int, u int) returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.mostrar_tienda_admin(pg_temp.uid(u))); end $f$;
create function pg_temp.oc(quien int, c int, a text, m text default 'Insultos') returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.ocultar_calificacion_admin(pg_temp.uid(c), a, m)); end $f$;
create function pg_temp.mc(quien int, c int) returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.mostrar_calificacion_admin(pg_temp.uid(c))); end $f$;
create function pg_temp.ficha(quien int, u int) returns jsonb language plpgsql as $f$
begin perform pg_temp.como(quien); return public.cuenta_admin(pg_temp.uid(u)); end $f$;
create function pg_temp.mio(quien int) returns jsonb language plpgsql as $f$
begin perform pg_temp.como(quien); return public.mi_perfil_moderado(); end $f$;
create function pg_temp.rep() returns text language sql as $f$
  select concat_ws('/', r->>'promedioCalificacion', r->>'totalCalificaciones', json_array_length(r->'calificacionesRecientes'))
    from public.obtener_reputacion(pg_temp.uid(7710)) r;
$f$;
create function pg_temp.lee(quien int, consulta text) returns bigint language plpgsql as $f$
declare v bigint; begin perform pg_temp.como(quien); execute consulta into v; return v; end $f$;
create function pg_temp.vencer(u int) returns void language sql security definer as $f$
  update moderacion.perfil_bloqueos set hasta = now() - interval '1 second' where usuario_id = pg_temp.uid(u);
$f$;
create function pg_temp.retiradas() returns bigint language sql security definer as $f$ select count(*) from moderacion.fotos_retiradas $f$;
create function pg_temp.eventos(id uuid) returns text language sql security definer as $f$
  select coalesce(string_agg(e.objetivo_tipo || '/' || e.accion, ' | ' order by e.id), '') from moderacion.eventos e where e.objetivo_id = $1;
$f$;

-- Permisos.
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute'), 'solo authenticated: ' || f)
  from unnest(array['public.quitar_foto_perfil_admin(uuid,text)', 'public.corregir_nombre_admin(uuid,text,text,text)',
    'public.ocultar_tienda_admin(uuid,text)', 'public.mostrar_tienda_admin(uuid,text)', 'public.tiendas_por_revisar_admin()',
    'public.ocultar_calificacion_admin(uuid,text,text)', 'public.mostrar_calificacion_admin(uuid,text)',
    'public.calificaciones_admin(uuid)', 'public.mi_perfil_moderado()', 'public.mis_calificaciones_ocultas()',
    'public.tienda_disponible(text)']) f;
select ok(has_function_privilege('service_role', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
    and not has_function_privilege('anon', f, 'execute'), 'solo service_role: ' || f)
  from unnest(array['public.tomar_fotos_retiradas(integer)', 'public.confirmar_foto_retirada(uuid)',
    'public.fotos_retiradas_vencidas(integer)', 'public.confirmar_foto_retirada_borrada(uuid)']) f;
select ok(not has_table_privilege(r, t, p), 'sin acceso directo: ' || t || ' ' || r || ' ' || p)
  from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['select', 'insert', 'update', 'delete']) p,
    unnest(array['moderacion.fotos_retiradas', 'moderacion.perfil_bloqueos', 'moderacion.tiendas_ocultas',
      'moderacion.calificaciones_ocultas']) t;
select is((select public from storage.buckets where id = 'fotos-retiradas'), false, 'bucket privado');

set local role authenticated;

select is(array[pg_temp.qf(n, 7710), pg_temp.cn(n, 7710, 'Ana', 'Paz'), pg_temp.ot(n, 7710), pg_temp.mt(n, 7710),
    pg_temp.oc(n, 880, 'toda'), pg_temp.mc(n, 880)], array_fill('NO_AUTORIZADO'::text, array[6]),
  'sin nivel: ' || coalesce(n::text, 'sin sesión'))
  from unnest(array[null, 7703, 7710, 7712]) n;
select pg_temp.como(7703);
select is(pg_temp.cod(public.calificaciones_admin(pg_temp.uid(7710))), 'NO_AUTORIZADO', 'pagos no ve calificaciones');
select is(pg_temp.cod(public.tiendas_por_revisar_admin()), 'NO_AUTORIZADO', 'pagos no ve tiendas');

-- Foto.
select is(pg_temp.qf(7702, 7710, ' '), 'MOTIVO_INVALIDO', 'pide motivo');
select is(pg_temp.qf(7702, 7799), 'NO_ENCONTRADA', 'cuenta que no está');
select is(pg_temp.qf(7702, 7702), 'ES_PROPIA', 'la propia no');
select is(pg_temp.qf(7704, 7702), 'ES_DEL_EQUIPO', 'al equipo solo el Dueño');
select is(pg_temp.qf(7702, 7713), 'SIN_FOTO', 'sin foto');
select is(pg_temp.retiradas(), 0::bigint, 'nada anotado');
select is(pg_temp.qf(7702, 7710), 'ok', 'quita la foto');
select is(pg_temp.qf(7702, 7710), 'SIN_FOTO', 'repetir no duplica');
select is(pg_temp.retiradas(), 1::bigint, 'anotada una vez');
reset role;
select is((select foto_perfil from public.usuarios where id = pg_temp.uid(7710)), null, 'sin foto');
select is((select autor_foto from public.live_mensajes where id = pg_temp.uid(700)), null, 'ni en el chat');
set local role authenticated;

select pg_temp.como(7710);
select throws_ok(format('update public.usuarios set foto_perfil = %L where id = %L', pg_temp.foto(802), pg_temp.uid(7710)),
  '42501', 'Remata quitó tu foto: todavía no podés subir otra.', 'directo por la API no');
select lives_ok(format('update public.usuarios set ciudad = %L, zona = %L, foto_perfil = null where id = %L', 'La Paz', 'Centro', pg_temp.uid(7710)),
  'otros campos y quitar sí');
reset role;
select throws_ok(format('update public.usuarios set foto_perfil = %L where id = %L', pg_temp.foto(802), pg_temp.uid(7710)),
  '42501', null, 'tampoco desde el backend');
select lives_ok(format('insert into public.usuarios(id, telefono, nombre_completo) values (%L, %L, %L)', pg_temp.uid(7715), '73707715', 'Alta Nueva'),
  'el alta nueva no se toca');
set local role authenticated;
select pg_temp.como(7711);
select lives_ok(format('update public.usuarios set foto_perfil = %L where id = %L', pg_temp.foto(803), pg_temp.uid(7711)), 'otra persona sí');
select pg_temp.vencer(7710);
select pg_temp.como(7710);
select lives_ok(format('update public.usuarios set foto_perfil = %L where id = %L', pg_temp.foto(802), pg_temp.uid(7710)), 'vencido el plazo, sí');
select is(pg_temp.mio(7710)->'foto', 'null'::jsonb, 'vencido no se informa');
select is(pg_temp.qf(7702, 7710, 'Otra vez'), 'ok', 'se vuelve a quitar');

-- Nombre.
select is(pg_temp.cn(7702, 7710, 'X', 'Paz'), 'NOMBRE_INVALIDO', 'corto');
select is(pg_temp.cn(7702, 7710, 'Ana1', 'Paz'), 'NOMBRE_INVALIDO', 'solo letras');
select is(pg_temp.cn(7702, 7710, 'Ana', null), 'NOMBRE_INVALIDO', 'sin apellido');
select is(pg_temp.cn(7702, 7710, ' Grosero ', 'Total'), 'SIN_CAMBIOS', 'igual');
select is(pg_temp.cn(7702, 7702, 'Ana', 'Paz'), 'ES_PROPIA', 'propio no');
select pg_temp.como(7702);
select is(public.corregir_nombre_admin(pg_temp.uid(7710), 'Ana', 'Paz', 'Insulto') - 'hasta',
  '{"ok":true,"nombre":"Ana Paz","perdio_verificacion":false}'::jsonb, 'corrige');
select is((select autor_nombre from public.live_mensajes where id = pg_temp.uid(700)),
  (select autor_nombre from public.live_mensajes where id = pg_temp.uid(700) and autor_nombre not like 'Grosero%'), 'el chat cambia');
select pg_temp.como(7710);
select throws_ok(format('update public.usuarios set nombre = %L where id = %L', 'Grosero', pg_temp.uid(7710)),
  '42501', 'Remata corrigió tu nombre: todavía no podés cambiarlo.', 'no puede volver atrás');
select throws_ok(format('update public.usuarios set apellido = %L where id = %L', 'Total', pg_temp.uid(7710)), '42501', null, 'ni el apellido');
select lives_ok(format('update public.usuarios set nombre = %L, apellido = %L, zona = %L where id = %L', 'Ana', 'Paz', 'Sur', pg_temp.uid(7710)),
  'guardar el mismo nombre con otros datos sí');
select is(pg_temp.cn(7702, 7710, 'Eva', 'Paz'), 'ok', 'Remata puede corregir de nuevo');
select is((pg_temp.mio(7710)->'nombre') - 'hasta' - 'en', '{"motivo":"Insulto en el nombre","nombre_nuevo":"Eva Paz"}'::jsonb, 've motivo, no quién');
select is((pg_temp.mio(7710)->'foto') - 'hasta' - 'en', '{"motivo":"Otra vez"}'::jsonb, 'la foto tampoco dice quién');
select is(pg_temp.mio(7712), '{"ok":true,"foto":null,"nombre":null,"tienda":null}'::jsonb, 'lo ajeno no se ve');
select is(pg_temp.cod(pg_temp.mio(null)), 'NO_AUTORIZADO', 'sin sesión no');
select pg_temp.vencer(7710);
select pg_temp.como(7710);
select lives_ok(format('update public.usuarios set nombre = %L where id = %L', 'Rosa', pg_temp.uid(7710)), 'vencido, cambia');

-- Tienda.
select is(pg_temp.mt(7702, 7710), 'ESTADO_INVALIDO', 'no estaba oculta');
select is(pg_temp.ot(7702, 7713), 'NO_ENCONTRADA', 'sin tienda');
select is(pg_temp.ot(7702, 7702), 'ES_PROPIA', 'la propia no');
select is(pg_temp.ot(7704, 7702), 'ES_DEL_EQUIPO', 'del equipo no');
select is(pg_temp.ot(7702, 7710), 'ok', 'oculta');
select is(pg_temp.ot(7704, 7710), 'YA_OCULTA', 'repetida');
set local role anon;
select pg_temp.como(null);
select is((select count(*) from public.tiendas where id = pg_temp.uid(870)), 0::bigint, 'anon no la lee');
select is((select count(*) from public.tiendas where id = pg_temp.uid(871)), 1::bigint, 'las demás sí');
set local role authenticated;
select pg_temp.como(7712);
select is((select count(*) from public.tiendas where id = pg_temp.uid(870)), 0::bigint, 'otra persona no');
select is(public.tienda_disponible('fea-tienda'), false, 'la dirección sigue ocupada');
select is(public.tienda_disponible('libre-ya'), true, 'otra libre');
select pg_temp.como(7710);
select is((select count(*) from public.tiendas where id = pg_temp.uid(870)), 1::bigint, 'la lee su dueño');
select pg_temp.como(7704);
select is((select count(*) from public.tiendas where id = pg_temp.uid(870)), 1::bigint, 'la lee un moderador');
select pg_temp.como(7701);
select is((select count(*) from public.tiendas where id = pg_temp.uid(870)), 1::bigint, 'la lee el dueño de Remata');
select pg_temp.como(7703);
select is((select count(*) from public.tiendas where id = pg_temp.uid(870)), 0::bigint, 'pagos no');
select pg_temp.como(7702);
select is(public.tiendas_por_revisar_admin()->'tiendas', '[]'::jsonb, 'sin cambio no hay que revisar');
select pg_temp.como(7710);
update public.tiendas set slug = 'otra-tienda' where usuario_id = pg_temp.uid(7710);
select is((pg_temp.mio(7710)->'tienda') - 'en', '{"motivo":"Nombre ofensivo","slug":"otra-tienda","por_revisar":true}'::jsonb, 'por revisar');
select pg_temp.como(7712);
select is((select count(*) from public.tiendas where id = pg_temp.uid(870)), 0::bigint, 'sigue oculta');
select pg_temp.como(7702);
select is((select (x - 'desde') from jsonb_array_elements(public.tiendas_por_revisar_admin()->'tiendas') x),
  jsonb_build_object('usuario_id', pg_temp.uid(7710), 'nombre', 'Rosa Paz', 'slug', 'otra-tienda', 'slug_anterior', 'fea-tienda',
    'motivo', 'Nombre ofensivo'), 'en la lista');
select is(public.pendientes_admin()->'tiendas'->>'total', '1', 'pendiente');
select pg_temp.como(7703);
select ok(not public.pendientes_admin() ? 'tiendas', 'pagos sin tiendas');
select pg_temp.como(7710);
update public.tiendas set slug = 'fea-tienda' where usuario_id = pg_temp.uid(7710);
select is(pg_temp.mio(7710)->'tienda'->>'por_revisar', 'false', 'volver a la anterior no pide revisión');
update public.tiendas set slug = 'otra-tienda' where usuario_id = pg_temp.uid(7710);
select is(pg_temp.ot(7702, 7710, 'La nueva también'), 'ok', 'rechaza la nueva');
select is((pg_temp.ficha(7702, 7710)->'cuenta'->'tienda') - 'oculta_en',
  '{"slug":"otra-tienda","motivo":"La nueva también","por":"Persona 7702","por_revisar":false,"slug_anterior":"otra-tienda"}'::jsonb, 'ficha');
select is(pg_temp.mt(7702, 7710), 'ok', 'muestra');
select is(pg_temp.mt(7702, 7710), 'ok', 'repetir no es error');
select pg_temp.como(7712);
select is((select count(*) from public.tiendas where id = pg_temp.uid(870)), 1::bigint, 'vuelve a leerse');

-- Calificaciones.
select is(pg_temp.rep(), '3.0/3/3', 'reputación antes');
select is(pg_temp.oc(7702, 880, 'algo'), 'ALCANCE_INVALIDO', 'alcance');
select is(pg_temp.oc(7702, 899, 'toda'), 'NO_ENCONTRADA', 'no existe');
select is(pg_temp.oc(7702, 882, 'comentario'), 'SIN_COMENTARIO', 'sin comentario');
select is(pg_temp.oc(7702, 883, 'toda'), 'ES_PROPIA', 'la que recibió no');
select is(pg_temp.oc(7702, 884, 'toda'), 'ES_DEL_EQUIPO', 'la del equipo no');
select is(pg_temp.mc(7702, 880), 'ESTADO_INVALIDO', 'no estaba oculta');
-- Quien calificó también puede ser del equipo: no lee quién la ocultó.
select is(pg_temp.oc(7701, 884, 'toda'), 'ok', 'el Dueño oculta la del equipo');
select pg_temp.como(7704);
select is((select x->'oculta'->'por' from jsonb_array_elements(public.calificaciones_admin(pg_temp.uid(7712))->'calificaciones') x
    where x->>'id' = pg_temp.uid(884)::text), 'null'::jsonb, 'sin el nombre para quien la escribió');
select pg_temp.como(7702);
select is((select x->'oculta'->>'por' from jsonb_array_elements(public.calificaciones_admin(pg_temp.uid(7712))->'calificaciones') x
    where x->>'id' = pg_temp.uid(884)::text), 'Persona 7701', 'el resto del equipo sí');
select is(pg_temp.oc(7702, 880, 'comentario'), 'ok', 'oculta el comentario');
select is(pg_temp.oc(7702, 880, 'comentario'), 'YA_OCULTA', 'repetida');
select pg_temp.como(7712);
select is((select concat_ws('/', puntaje, coalesce(comentario, '-')) from public.calificaciones where id = pg_temp.uid(880)), '1/-', 'queda el puntaje');
select is(pg_temp.rep(), '3.0/3/3', 'sigue contando');
select is(pg_temp.oc(7702, 880, 'toda'), 'ok', 'pasa a toda');
select is(pg_temp.lee(n, format('select count(*) from public.calificaciones where id = %L', pg_temp.uid(880))), veces::bigint, 'lectura de ' || coalesce(n::text, 'anónimo'))
  from (values (7710, 0), (7712, 0), (7703, 0), (7711, 1), (7702, 1), (7701, 1)) v(n, veces);
set local role anon;
select pg_temp.como(null);
select is((select count(*) from public.calificaciones where id = pg_temp.uid(880)), 0::bigint, 'anon no');
select is(pg_temp.rep(), '4.0/2/2', 'fuera de la reputación');
set local role authenticated;
select pg_temp.como(7702);
select is(pg_temp.cod(public.calificaciones_admin(pg_temp.uid(7702))), 'ES_PROPIA', 'las propias no');
select is(public.calificaciones_admin(pg_temp.uid(7710)) - 'calificaciones', '{"ok":true,"promedio":4.0,"total":2}'::jsonb, 'resumen');
select is((select (x - 'creado_en') #- '{oculta,en}' from jsonb_array_elements(public.calificaciones_admin(pg_temp.uid(7710))->'calificaciones') x
    where x->>'id' = pg_temp.uid(880)::text),
  jsonb_build_object('id', pg_temp.uid(880), 'puntaje', 1, 'comentario', 'Un desastre', 'titulo', 'Producto',
    'autor', jsonb_build_object('id', pg_temp.uid(7711), 'nombre', 'Persona 7711'),
    'oculta', jsonb_build_object('alcance', 'toda', 'motivo', 'Insultos', 'por', 'Persona 7702')), 'con el original');
select pg_temp.como(7711);
select is((select (x - 'en') from jsonb_array_elements(public.mis_calificaciones_ocultas()->'calificaciones') x),
  jsonb_build_object('id', pg_temp.uid(880), 'orden_id', 'o1', 'alcance', 'toda', 'comentario', 'Un desastre', 'puntaje', 1,
    'motivo', 'Insultos'), 'quien la escribió sabe qué y por qué');
select pg_temp.como(7710);
select is(public.mis_calificaciones_ocultas()->'calificaciones', '[]'::jsonb, 'quien la recibió no');
select is(pg_temp.oc(7704, 880, 'comentario'), 'ok', 'vuelve a solo comentario');
select is(pg_temp.rep(), '3.0/3/3', 'cuenta otra vez');
select is(pg_temp.mc(7702, 880), 'ok', 'muestra');
select is(pg_temp.mc(7702, 880), 'ok', 'repetir no es error');
select is((select comentario from public.calificaciones where id = pg_temp.uid(880)), 'Un desastre', 'original restaurado');

-- Historial y ficha.
select is(pg_temp.eventos(pg_temp.uid(880)), 'calificacion/calificacion_ocultada | calificacion/calificacion_ocultada | calificacion/calificacion_ocultada | calificacion/calificacion_mostrada', 'eventos');
select is(pg_temp.eventos(pg_temp.uid(7710)),
  'perfil/foto_quitada | perfil/foto_quitada | perfil/nombre_corregido | perfil/nombre_corregido | tienda/tienda_ocultada | tienda/tienda_ocultada | tienda/tienda_mostrada', 'eventos de perfil');
select is(pg_temp.lee(n, $q$select count(*) from public.historial_admin() where objetivo_tipo in ('perfil', 'tienda', 'calificacion')$q$), veces::bigint, 'historial de ' || n)
  from (values (7702, 12), (7701, 12), (7703, 0)) v(n, veces);
select is((select count(*) from jsonb_array_elements(pg_temp.ficha(7702, 7710)->'historial') h), 7::bigint, 'en la ficha');
select is((select count(*) from jsonb_array_elements(pg_temp.ficha(7702, 7711)->'historial') h), 4::bigint, 'calificaciones en la ficha del autor');
select is(pg_temp.ficha(7703, 7710)->'historial', '[]'::jsonb, 'pagos no las ve');
select ok(not (pg_temp.ficha(7703, 7710)->'cuenta' ?| array['foto', 'foto_bloqueada_hasta', 'nombre_bloqueado_hasta', 'tienda', 'fotos_retiradas']), 'ni las claves');
select is(jsonb_array_length(pg_temp.ficha(7702, 7710)->'cuenta'->'fotos_retiradas'), 2, 'fotos retiradas');
select is((pg_temp.ficha(7702, 7710)->'cuenta'->'fotos_retiradas'->0) - 'en' - 'ruta_copia',
  jsonb_build_object('ruta', pg_temp.foto(802), 'motivo', 'Otra vez', 'por', 'Persona 7702', 'copiada', false), 'la más nueva primero');

-- Denunciar no se toca; limpieza de fotos.
reset role;
insert into storage.objects(bucket_id, name, owner_id, created_at)
select 'fotos-productos', pg_temp.uid(7710) || '/' || pg_temp.foto(f), pg_temp.uid(7710)::text, now() - interval '2 days'
  from (values (810), (811)) v(f);
select moderacion.retirar_foto('fotos-productos', pg_temp.uid(7710) || '/' || pg_temp.foto(810), pg_temp.uid(7710), 'Prueba');
select is((select string_agg(x, ',') from public.fotos_producto_huerfanas(100) x), pg_temp.uid(7710) || '/' || pg_temp.foto(811),
  'una retirada sin copiar no es huérfana');
update public.usuarios set foto_perfil = pg_temp.foto(802) where id = pg_temp.uid(7710);

set local role service_role;
create temporary table por_copiar on commit drop as select * from public.tomar_fotos_retiradas(10);
select is((select count(*) from por_copiar), 3::bigint, 'tres por copiar');
select is((select borrar_publica from por_copiar where ruta = pg_temp.foto(801)), true, 'nadie más la usa: se borra');
select is((select borrar_publica from por_copiar where ruta = pg_temp.foto(802)), false, 'en uso: solo copiar');
select ok((select bool_and(ruta_copia = id || '/' || ruta) from por_copiar), 'ruta de la copia');
select is((select count(*) from public.fotos_retiradas_vencidas(10)), 0::bigint, 'nada vencido');
select is(pg_temp.cod(public.confirmar_foto_retirada(pg_temp.uid(1))), 'NO_ENCONTRADA', 'no existe');
select is(pg_temp.cod(public.confirmar_foto_retirada(id)), 'ok', 'confirma') from por_copiar;
select is((select count(*) from public.tomar_fotos_retiradas(10)), 0::bigint, 'nada pendiente');
select is((select count(*) from public.fotos_producto_huerfanas(100)), 2::bigint, 'copiada ya se puede limpiar');
select is(pg_temp.cod(public.confirmar_foto_retirada_borrada(id)), 'NO_ENCONTRADA', 'antes de 90 días no') from por_copiar limit 1;
reset role;
update moderacion.fotos_retiradas set en = now() - interval '91 days';
set local role service_role;
select is((select count(*) from public.fotos_retiradas_vencidas(10)), 3::bigint, 'vencidas');
select is(pg_temp.cod(public.confirmar_foto_retirada_borrada(id)), 'ok', 'borrada') from por_copiar;
select is((select count(*) from public.fotos_retiradas_vencidas(10)), 0::bigint, 'no se repiten');
reset role;

-- La copia la lee el equipo de moderación.
insert into storage.objects(bucket_id, name) values ('fotos-retiradas', 'x/copia.jpg');
set local role authenticated;
select is(pg_temp.lee(n, $q$select count(*) from storage.objects where bucket_id = 'fotos-retiradas'$q$), veces::bigint, 'copia visible para ' || n)
  from (values (7701, 1), (7702, 1), (7703, 0), (7710, 0)) v(n, veces);
set local role anon;
select is((select count(*) from storage.objects where bucket_id = 'fotos-retiradas'), 0::bigint, 'anon no');
reset role;

select * from finish();
rollback;
