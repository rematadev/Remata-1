-- Denuncias: quién puede, una por persona y cosa, cómo se juntan, qué las cierra y qué no se cuenta.
begin;
select no_plan();

-- 7501 dueño, 7502 moderador, 7503 pagos, 7504 otro moderador; 7510 vende, 7511 a 7514 denuncian, 7515 otra que vende.
create function pg_temp.uid(n int) returns uuid language sql immutable as
  $f$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
insert into auth.users(id, email, phone_confirmed_at) select pg_temp.uid(n), 'de' || n || '@test.local', now() from generate_series(7501, 7516) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre_usuario)
select pg_temp.uid(n), '7350' || n, 'Persona ' || n, 'denu_' || n from generate_series(7501, 7516) n;
insert into moderacion.administradores(usuario_id, niveles) values
  (pg_temp.uid(7501), '{dueno}'), (pg_temp.uid(7502), '{moderador}'), (pg_temp.uid(7503), '{pagos}'), (pg_temp.uid(7504), '{moderador}');
-- Subastas 1301 a 1305 de 7510, 1306 de 7502 (equipo), 1307 de 7515 en borrador.
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
select pg_temp.uid(n), pg_temp.uid(case n when 306 then 7502 when 307 then 7515 else 7510 end), 'otros', 'otros-otros', 'Producto ' || n,
  'buen_estado', (case n when 307 then 'borrador' else 'en_subasta' end)::public.estado_producto, 10 from generate_series(301, 307) n;
insert into public.subastas(id, producto_id, vendedor_id, estado, precio_actual, inicia_en, finaliza_en)
select pg_temp.uid(n + 1000), pg_temp.uid(n), pg_temp.uid(case n when 306 then 7502 when 307 then 7515 else 7510 end), 'activa', 10,
  now() - interval '1 hour', now() + interval '48 hours' from generate_series(301, 307) n;
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
values (pg_temp.uid(320), pg_temp.uid(7515), 'otros', 'otros-otros', 'Del live', 'buen_estado', 'borrador', 10);
insert into public.lives(id, vendedor_id, titulo, estado) values
  (pg_temp.uid(900), pg_temp.uid(7515), 'Live Uno', 'en_vivo'), (pg_temp.uid(901), pg_temp.uid(7510), 'En armado', 'preparando');
insert into public.live_productos(id, live_id, producto_id, precio, orden, salio_en)
values (pg_temp.uid(420), pg_temp.uid(900), pg_temp.uid(320), 50, 1, now());
insert into public.live_mensajes(id, live_id, usuario_id, autor_nombre, texto) values
  (pg_temp.uid(500), pg_temp.uid(900), pg_temp.uid(7511), 'Nico', 'Te vendo por fuera'),
  (pg_temp.uid(501), pg_temp.uid(900), pg_temp.uid(7511), 'Nico', 'Otro mensaje');

create function pg_temp.como(n int) returns void language sql as $f$
  select set_config('request.jwt.claims',
    case when n is null then '{}' else json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text end, true);
$f$;
create function pg_temp.cod(v jsonb) returns text language sql immutable as
  $f$ select case when (v->>'ok')::boolean then 'ok' else v->>'codigo' end $f$;
create function pg_temp.den(quien int, t text, o int, m text default 'otro', d text default 'Lo que pasó') returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.denunciar(t, pg_temp.uid(o), m, d)); end $f$;
create function pg_temp.lista(quien int, res boolean default false) returns text language plpgsql as $f$
begin
  perform pg_temp.como(quien);
  return (select coalesce(string_agg(concat_ws(':', x->>'tipo', x->>'titulo', x->>'personas', x->>'accion'), ' | ' order by ord), '')
            from jsonb_array_elements(public.denuncias_admin(res)->'denuncias') with ordinality t(x, ord));
end $f$;
create function pg_temp.ver(quien int, t text, o int, r uuid default null) returns jsonb language plpgsql as $f$
begin perform pg_temp.como(quien); return public.denuncia_admin(t, pg_temp.uid(o), r); end $f$;
create function pg_temp.res(quien int, t text, o int, m text, x text default 'No se puede vender.', h bigint default null, lp int default null)
returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.resolver_denuncias(t, pg_temp.uid(o), m, x, h, pg_temp.uid(lp))); end $f$;
create function pg_temp.eventos(n int) returns text language sql security definer as $f$
  select coalesce(string_agg(objetivo_tipo || '/' || accion || ':' || motivo, ' | ' order by id), '') from moderacion.eventos where objetivo_id = pg_temp.uid(n);
$f$;
create function pg_temp.cuantas() returns bigint language sql security definer as $f$ select count(*) from moderacion.denuncias $f$;

-- Permisos.
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute'), 'solo authenticated: ' || f)
  from unnest(array['public.mi_denuncia(text,uuid)', 'public.denunciar(text,uuid,text,text)', 'public.denuncias_admin(boolean)',
    'public.denuncia_admin(text,uuid,uuid)', 'public.resolver_denuncias(text,uuid,text,text,bigint,uuid)']) f;
select ok(not has_table_privilege(r, t, 'select') and not has_table_privilege(r, t, 'insert'), 'sin acceso directo: ' || r || ' ' || t)
  from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['moderacion.denuncias', 'moderacion.denuncias_resueltas']) t;
select ok(not has_function_privilege('authenticated', 'moderacion.cerrar_denuncias(text,uuid,text,text,uuid,bigint)', 'execute'), 'cerrar no se llama suelto');

set local role authenticated;

-- Denunciar.
select is(pg_temp.den(null, 'subasta', 1301), 'NO_AUTORIZADO', 'sin sesión no');
select is(pg_temp.den(7511, 'subasta', 1301, 'suplanta'), 'MOTIVO_INVALIDO', 'un motivo de otra cosa no');
select is(pg_temp.den(7511, 'subasta', 1301, null), 'MOTIVO_INVALIDO', 'sin motivo no');
select is(pg_temp.den(7511, 'tienda', 1301), 'MOTIVO_INVALIDO', 'un tipo que no existe no');
select is(pg_temp.den(7511, null, 1301), 'MOTIVO_INVALIDO', 'sin tipo no');
select is(pg_temp.den(7511, 'subasta', null), 'MOTIVO_INVALIDO', 'sin cosa no');
select is(pg_temp.den(7511, 'subasta', 1301, 'otro', E' \n '), 'DETALLE_INVALIDO', 'otra cosa pide texto');
select is(pg_temp.den(7511, 'subasta', 1301, 'falso', repeat('a', 501)), 'DETALLE_INVALIDO', 'hasta 500');
select is(pg_temp.den(7510, 'subasta', 1301), 'ES_PROPIA', 'lo tuyo no');
select is(pg_temp.den(7510, 'cuenta', 7510), 'ES_PROPIA', 'tu cuenta no');
select is(pg_temp.den(7511, 'subasta', 1307), 'NO_ENCONTRADA', 'un borrador no');
select is(pg_temp.den(7511, 'live', 901), 'NO_ENCONTRADA', 'un live sin empezar no');
select is(pg_temp.den(7511, 'mensaje', 999), 'NO_ENCONTRADA', 'un mensaje que no está');
select is(pg_temp.cuantas(), 0::bigint, 'nada quedó guardado');
select is((select public.mi_denuncia('subasta', pg_temp.uid(1301))), '{"ok":true,"denuncia":null}'::jsonb, 'todavía no la denunció');
select is(pg_temp.den(7511, 'subasta', 1301, 'falso', null), 'ok', 'un motivo común no pide texto');
select is((public.mi_denuncia('subasta', pg_temp.uid(1301))->'denuncia') - 'creado_en', '{"revisada":false}'::jsonb, 'ya la denunció');
select is(pg_temp.den(7511, 'subasta', 1301, 'falso', null), 'ok', 'repetir el mismo envío no es error');
select is(pg_temp.den(7511, 'subasta', 1301, 'prohibido', null), 'YA_DENUNCIADA', 'una por persona y cosa');
select is(pg_temp.cuantas(), 1::bigint, 'una sola guardada');
select is(pg_temp.den(7512, 'subasta', 1301, 'falso', ' Es copia '), 'ok', 'otra persona sí');
select is(pg_temp.den(7513, 'subasta', 1301, 'otro', 'Foto ajena'), 'ok', 'y otra');
select is(pg_temp.den(7512, 'subasta', 1302, 'ofensivo', null), 'ok', 'otra subasta');
select is(pg_temp.den(7512, 'live', 900, 'prohibido', null), 'ok', 'un live');
select is(pg_temp.den(7512, 'mensaje', 500, 'pago_fuera', null), 'ok', 'un mensaje');
select is(pg_temp.den(7512, 'cuenta', 7510, 'estafa', null), 'ok', 'una cuenta');
select is((select estado::text from public.subastas where id = pg_temp.uid(1301)), 'activa', 'nada se oculta solo');

-- Quién las ve y en qué orden.
select is(pg_temp.cod(pg_temp.ver(n, 'subasta', 1301)), 'NO_AUTORIZADO', 'no ve el detalle: ' || n) from unnest(array[7503, 7510, 7512]) n;
select is(pg_temp.res(n, 'subasta', 1301, 'descartar'), 'NO_AUTORIZADO', 'no resuelve: ' || n) from unnest(array[7503, 7510, 7512]) n;
select is(pg_temp.lista(7503), '', 'pagos y soporte no ve la lista');
select is(pg_temp.cod(public.denuncias_admin()), 'NO_AUTORIZADO', 'y se lo dice');
select is(split_part(pg_temp.lista(7502), ' | ', 1), 'live:Live Uno:1', 'primero el live en vivo');
select is(split_part(pg_temp.lista(7502), ' | ', 2), 'subasta:Producto 301:3', 'después, lo que más gente denunció');
select is((public.pendientes_admin()->'denuncias'->>'total')::int, 5, 'el Inicio cuenta cosas, no personas');
select is(pg_temp.ver(7503, 'subasta', 1301)->'x', null, 'nada para pagos');
select ok(not (public.pendientes_admin() ? 'denuncias'), 'el Inicio de pagos no las trae');

-- Detalle.
create temporary table det on commit drop as select pg_temp.ver(7502, 'subasta', 1301)->'denuncia' as d;
select is((select d->'motivos' from det), '[{"total":2,"motivo":"falso"},{"total":1,"motivo":"otro"}]'::jsonb, 'motivos contados');
select is((select string_agg(x->>'nombre' || ':' || (x->>'texto'), ' | ' order by o) from det, jsonb_array_elements(d->'dichos') with ordinality t(x, o)),
  'Persona 7513:Foto ajena | Persona 7512:Es copia', 'lo que contaron, con nombre, solo para el equipo');
select is((select d->>'sin_detalle' from det), '1', 'quién no escribió nada');
select is((select d->'medidas' from det), '["ocultar","cancelar","revisar_cuenta"]'::jsonb, 'medidas de una subasta');
select is(pg_temp.ver(7502, 'live', 900)->'denuncia'->'medidas', '["cortar","sacar_producto","revisar_cuenta"]'::jsonb, 'medidas de un live');
select is(pg_temp.ver(7502, 'live', 900)->'denuncia'->'productos'->0->>'titulo', 'Del live', 'los productos que se pueden sacar');
select is(pg_temp.ver(7502, 'mensaje', 500)->'denuncia'->'medidas', '["ocultar","silenciar","revisar_cuenta"]'::jsonb, 'medidas de un mensaje');
select is(pg_temp.ver(7502, 'cuenta', 7510)->'denuncia'->'medidas', '["revisar_cuenta"]'::jsonb, 'el moderador no cierra cuentas');
select is(pg_temp.ver(7501, 'cuenta', 7510)->'denuncia'->'medidas', '["revisar_cuenta","cerrar_cuenta"]'::jsonb, 'el dueño sí');
select is(pg_temp.res(7502, 'cuenta', 7510, 'cerrar_cuenta'), 'ESTADO_INVALIDO', 'ni llamando directo');

-- Descartar: solo lo que se leyó; no cambia nada y vuelve si alguien más denuncia.
select is(pg_temp.res(7502, 'subasta', 1301, 'descartar', repeat('a', 501)), 'MOTIVO_INVALIDO', 'nota hasta 500');
select is(pg_temp.den(7514, 'subasta', 1301, 'prohibido', null), 'ok', 'entra una mientras se lee');
select is(pg_temp.res(7502, 'subasta', 1301, 'descartar', null, (select (d->>'hasta')::bigint from det)), 'ok', 'descarta las leídas');
select is(pg_temp.ver(7502, 'subasta', 1301)->'denuncia'->>'personas', '1', 'la que no se leyó sigue pendiente');
select is(pg_temp.res(7502, 'subasta', 1301, 'descartar', 'Es original'), 'ok', 'descarta la última');
select is(pg_temp.res(7504, 'subasta', 1301, 'descartar'), 'YA_RESUELTA', 'la segunda persona se entera');
select is(pg_temp.res(7504, 'subasta', 1301, 'ocultar'), 'YA_RESUELTA', 'y su medida no se toma');
select is(pg_temp.eventos(1301), 'denuncia/denuncias_descartadas:Se descartaron 3 denuncias. | denuncia/denuncias_descartadas:Es original', 'queda en el historial');
select is((select estado::text from public.subastas where id = pg_temp.uid(1301)), 'activa', 'la subasta sigue igual');
select is((public.mis_avisos_remata())::text like '%1301%', false, 'sin aviso');
select is(pg_temp.ver(7504, 'subasta', 1301)->>'codigo', 'NO_ENCONTRADA', 'ya no está pendiente');
select is(pg_temp.ver(7504, 'subasta', 1301, (pg_temp.ver(7504, 'subasta', 1301)->>'resolucion_id')::uuid)->'denuncia'->'resolucion'->>'accion',
  'descartada', 'pero se puede abrir lo que se decidió');
select is(pg_temp.den(7516, 'subasta', 1301, 'falso', null), 'ok', 'si alguien más denuncia');
select is(pg_temp.ver(7502, 'subasta', 1301)->'denuncia'->>'personas', '1', 'vuelve a aparecer, solo con la nueva');
select is((select (pg_temp.den(7512, 'subasta', 1301, 'otro', 'De nuevo'))), 'YA_DENUNCIADA', 'la misma persona no la reabre');
select is((public.mi_denuncia('subasta', pg_temp.uid(1301))->'denuncia') - 'creado_en', '{"revisada":true}'::jsonb, 'sabe que se revisó, no qué se decidió');

-- Medidas.
select is(pg_temp.res(7502, 'subasta', 1301, 'ocultar', ' '), 'MOTIVO_INVALIDO', 'la medida pide motivo');
select is(pg_temp.res(7502, 'subasta', 1301, 'cortar'), 'ESTADO_INVALIDO', 'una medida de otra cosa no');
select is(pg_temp.res(7502, 'subasta', 1301, null), 'ESTADO_INVALIDO', 'sin medida no');
select is(pg_temp.res(7502, 'subasta', 1301, 'ocultar', 'Es una copia'), 'ok', 'ocultar');
select is(pg_temp.ver(7502, 'subasta', 1301)->>'codigo', 'NO_ENCONTRADA', 'se cerró sola');
select matches(pg_temp.eventos(1301), 'subasta/subasta_ocultada:Es una copia$', 'un evento, el de siempre');
select is(pg_temp.den(7514, 'subasta', 1301, 'otro', 'x'), 'YA_DENUNCIADA', 'quien ya denunció sigue viendo su denuncia');
select is(pg_temp.den(7515, 'subasta', 1301), 'NO_ENCONTRADA', 'oculta ya no se denuncia');
-- Desde la otra parte del panel también se cierran.
select pg_temp.como(7502);
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1302), 'Ofensiva')), 'ok', 'cancela desde Publicaciones');
select is(pg_temp.ver(7502, 'subasta', 1302)->>'codigo', 'NO_ENCONTRADA', 'y se cierran igual');
select is(pg_temp.res(7502, 'live', 900, 'sacar_producto'), 'NO_ENCONTRADA', 'hay que elegir el producto');
select is(pg_temp.res(7502, 'live', 900, 'sacar_producto', 'Prohibido', null, 420), 'ok', 'saca el producto');
select is(pg_temp.ver(7502, 'live', 900)->>'codigo', 'NO_ENCONTRADA', 'el live queda resuelto');
select is((select estado::text from public.lives where id = pg_temp.uid(900)), 'en_vivo', 'y sigue en vivo');
select is(pg_temp.den(7513, 'live', 900, 'falso', null), 'ok', 'otra denuncia al live');
select is(pg_temp.res(7502, 'mensaje', 500, 'ocultar', 'Venta por fuera'), 'ok', 'oculta el mensaje');
select is(pg_temp.den(7514, 'mensaje', 500), 'NO_ENCONTRADA', 'ya oculto no se denuncia');
select is(pg_temp.res(7504, 'live', 900, 'cortar', 'Engaña'), 'ok', 'corta el live');
select is((select estado::text from public.lives where id = pg_temp.uid(900)), 'finalizado', 'cortado');
-- La medida sobre la cuenta cierra esa cosa y las denuncias de la cuenta, no las demás.
select is(pg_temp.den(7512, 'subasta', n, 'falso', null), 'ok', 'denuncia ' || n) from unnest(array[1303, 1304]) n;
select is(pg_temp.res(7502, 'subasta', 1303, 'revisar_cuenta', 'Varias copias'), 'ok', 'cuenta en revisión');
select is(pg_temp.eventos(7510), 'cuenta/en_revision:Varias copias', 'una sola decisión sobre la cuenta');
select is(pg_temp.lista(7502), 'subasta:Producto 304:1', 'queda la otra subasta');
select is(pg_temp.ver(7502, 'subasta', 1304)->'denuncia'->'medidas' ? 'revisar_cuenta', false, 'ya está en revisión');
select is(pg_temp.den(7510, 'cuenta', 7515), 'CUENTA_RESTRINGIDA', 'en revisión no denuncia');
select is(pg_temp.lista(7502, true) like '%subasta:Producto 301:3:descartada%', true, 'resueltas, una fila por decisión');
select is(pg_temp.lista(7502, true) like '%cuenta:Persona 7510:1:en_revision%', true, 'con lo que se decidió');

-- El equipo: no ve las suyas; las de otros del equipo solo las resuelve el dueño.
select is(pg_temp.den(7512, 'subasta', 1306, 'falso', null), 'ok', 'se puede denunciar a alguien del equipo');
select is(pg_temp.lista(7502) like '%306%', false, 'no ve las denuncias en su contra');
select is(pg_temp.ver(7502, 'subasta', 1306)->>'codigo', 'NO_ENCONTRADA', 'ni abriéndolas');
select is(pg_temp.res(7502, 'subasta', 1306, 'descartar'), 'YA_RESUELTA', 'ni las cierra');
select is(pg_temp.ver(7504, 'subasta', 1306)->'denuncia'->'puede_resolver', 'false'::jsonb, 'otro moderador las ve');
select is(pg_temp.res(7504, 'subasta', 1306, 'descartar'), 'ES_DEL_EQUIPO', 'pero no decide');
select is(pg_temp.ver(7501, 'subasta', 1306)->'denuncia'->'medidas', '["ocultar","cancelar"]'::jsonb, 'el dueño, sobre el contenido y no sobre la cuenta');
select is(pg_temp.res(7501, 'subasta', 1306, 'revisar_cuenta'), 'ESTADO_INVALIDO', 'ni llamando directo a la cuenta');
select is(pg_temp.ver(7501, 'subasta', 1306)->'denuncia'->'puede_resolver', 'true'::jsonb, 'el dueño sí resuelve');
select is(pg_temp.res(7501, 'subasta', 1306, 'descartar', null), 'ok', 'y la descarta');

-- El historial.
select pg_temp.como(7504);
select is((select sobre from public.historial_admin(null, 'denuncias_descartadas') limit 1), 'Producto 306', 'el historial dice de qué era');
select pg_temp.como(7502);
select is((select sobre from public.historial_admin(null, 'denuncias_descartadas') limit 1), 'Producto 301', 'la suya no la ve');
select pg_temp.como(7503);
select is((select count(*) from public.historial_admin(null, 'denuncias_descartadas')), 0::bigint, 'pagos no lo ve');
-- Cerrar la cuenta, y lo que queda cuando el mensaje se borra.
select is(pg_temp.den(7512, 'cuenta', 7515, 'suplanta', null), 'ok', 'otra cuenta');
select is(pg_temp.res(7501, 'cuenta', 7515, 'cerrar_cuenta', 'Se hace pasar por otra'), 'ok', 'el dueño la cierra');
reset role;
update public.live_mensajes set oculto_en = null where id = pg_temp.uid(501);
set local role authenticated;
select is(pg_temp.den(7513, 'mensaje', 501, 'insultos', null), 'ok', 'otro mensaje');
reset role;
delete from public.live_mensajes where id = pg_temp.uid(501);
-- Límite diario.
insert into moderacion.denuncias(tipo, objetivo_id, denunciado_id, denunciante_id, motivo, copia)
select 'mensaje', pg_temp.uid(8000 + n), pg_temp.uid(7510), pg_temp.uid(7514), 'insultos', 'x' from generate_series(1, 20) n;
set local role authenticated;
select is(pg_temp.ver(7502, 'mensaje', 501)->'denuncia'->>'titulo', 'Otro mensaje', 'queda la copia aunque se borre');
select is(pg_temp.ver(7502, 'mensaje', 501)->'denuncia'->'estado', 'null'::jsonb, 'y se sabe que ya no está');
select is(pg_temp.res(7502, 'mensaje', 501, 'descartar'), 'ok', 'se puede cerrar');
select is(pg_temp.den(7514, 'cuenta', 7511), 'LIMITE', 'veinte por día');

select * from finish();
rollback;
