-- Silencios del chat: quién puede, cada alcance, cuándo vence, qué se oculta y qué ve cada uno.
begin;
select no_plan();

-- 7601 dueño, 7602 moderador, 7603 pagos, 7604 otro moderador; 7610 vende, 7611 a 7615 escriben.
create function pg_temp.uid(n int) returns uuid language sql immutable as
  $f$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
insert into auth.users(id, email, phone_confirmed_at) select pg_temp.uid(n), 'si' || n || '@test.local', now() from generate_series(7601, 7616) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre_usuario)
select pg_temp.uid(n), '7360' || n, 'Persona ' || n, 'sile_' || n from generate_series(7601, 7616) n;
insert into moderacion.administradores(usuario_id, niveles) values
  (pg_temp.uid(7601), '{dueno}'), (pg_temp.uid(7602), '{moderador}'), (pg_temp.uid(7603), '{pagos}'), (pg_temp.uid(7604), '{moderador}');
insert into public.lives(id, vendedor_id, titulo, estado) values
  (pg_temp.uid(960), pg_temp.uid(7610), 'Live Uno', 'en_vivo'), (pg_temp.uid(961), pg_temp.uid(7616), 'Live Dos', 'en_vivo'),
  (pg_temp.uid(962), pg_temp.uid(7602), 'Del equipo', 'en_vivo');
insert into public.live_mensajes(id, live_id, usuario_id, autor_nombre, texto, created_at)
select pg_temp.uid(id), pg_temp.uid(live), pg_temp.uid(u), 'N' || u, t, now() - interval '1 hour' + id * interval '1 second'
  from (values (600, 960, 7611, 'uno'), (601, 960, 7611, 'dos'), (602, 960, 7612, 'tres'), (603, 960, 7610, 'vendo'),
    (604, 960, 7604, 'equipo'), (605, 960, 7613, 'cuatro'), (606, 961, 7611, 'otro live'), (607, 962, 7611, 'en el del equipo'),
    (608, 960, 7614, 'insulto'), (609, 960, 7614, 'más')) v(id, live, u, t);

create function pg_temp.como(n int) returns void language sql as $f$
  select set_config('request.jwt.claims',
    case when n is null then '{}' else json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text end, true);
$f$;
create function pg_temp.cod(v jsonb) returns text language sql immutable as
  $f$ select case when (v->>'ok')::boolean then 'ok' else v->>'codigo' end $f$;
create function pg_temp.sil(quien int, l int, u int, a text default 'live', o boolean default false, m text default 'Insultos') returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.silenciar_chat_admin(pg_temp.uid(l), pg_temp.uid(u), a, m, o)); end $f$;
create function pg_temp.env(quien int, l int) returns jsonb language plpgsql as $f$
begin perform pg_temp.como(quien); return public.enviar_mensaje_live(pg_temp.uid(l), 'hola'); end $f$;
create function pg_temp.mio(quien int, l int) returns jsonb language plpgsql as $f$
begin perform pg_temp.como(quien); return public.mi_silencio(pg_temp.uid(l))->'silencio'; end $f$;
create function pg_temp.ficha(quien int, u int) returns jsonb language plpgsql as $f$
begin perform pg_temp.como(quien); return public.cuenta_admin(pg_temp.uid(u)); end $f$;
create function pg_temp.id_de(u int, general boolean) returns uuid language sql security definer as $f$
  select id from moderacion.silencios where usuario_id = pg_temp.uid(u) and (live_id is null) = general
     and levantado_en is null order by desde desc limit 1;
$f$;
create function pg_temp.lev(quien int, s uuid, m text default null) returns text language plpgsql as $f$
begin perform pg_temp.como(quien); return pg_temp.cod(public.levantar_silencio_admin(s, m)); end $f$;
create function pg_temp.vencer(u int) returns void language sql security definer as $f$
  update moderacion.silencios set desde = desde - interval '8 days', hasta = hasta - interval '8 days'
   where usuario_id = pg_temp.uid(u) and live_id is null;
$f$;
create function pg_temp.eventos(n int) returns text language sql security definer as $f$
  select coalesce(string_agg(objetivo_tipo || '/' || accion || ':' || motivo, ' | ' order by id), '') from moderacion.eventos where objetivo_id = pg_temp.uid(n);
$f$;
create function pg_temp.cuantos() returns bigint language sql security definer as $f$ select count(*) from moderacion.silencios $f$;

-- Permisos.
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute'), 'solo authenticated: ' || f)
  from unnest(array['public.silenciar_chat_admin(uuid,uuid,text,text,boolean)', 'public.levantar_silencio_admin(uuid,text)',
    'public.personas_chat_admin(uuid)', 'public.mi_silencio(uuid)']) f;
select ok(not has_table_privilege(r, 'moderacion.silencios', p), 'sin acceso directo: ' || r || ' ' || p)
  from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['select', 'insert', 'update', 'delete']) p;
select ok(not has_function_privilege(r, 'moderacion.silenciar(uuid,uuid,text,text,boolean,uuid)', 'execute'), 'no se llama suelto: ' || r)
  from unnest(array['anon', 'authenticated', 'service_role']) r;

set local role authenticated;

select is(pg_temp.sil(n, 960, 7611), 'NO_AUTORIZADO', 'no silencia: ' || coalesce(n::text, 'sin sesión'))
  from unnest(array[null, 7603, 7610, 7612]) n;
select pg_temp.como(7603);
select is(pg_temp.cod(public.personas_chat_admin(pg_temp.uid(960))), 'NO_AUTORIZADO', 'pagos no ve quiénes escribieron');
select is(pg_temp.lev(7603, pg_temp.uid(1)), 'NO_AUTORIZADO', 'pagos no levanta');
select is(pg_temp.sil(7602, 960, 7611, 'live', false, ' '), 'MOTIVO_INVALIDO', 'pide motivo');
select is(pg_temp.sil(7602, 960, 7611, 'siempre'), 'ALCANCE_INVALIDO', 'no hay para siempre');
select is(pg_temp.sil(7602, 999, 7611), 'NO_ENCONTRADA', 'un live que no está');
select is(pg_temp.sil(7602, 960, 7602), 'ES_PROPIA', 'a uno mismo no');
select is(pg_temp.sil(7602, 960, 7610), 'ES_VENDEDORA', 'a quien vende en su live no');
select is(pg_temp.sil(7601, 960, 7610, '24h'), 'ES_VENDEDORA', 'ni el dueño');
select is(pg_temp.sil(7602, 960, 7604), 'ES_DEL_EQUIPO', 'un moderador no silencia al equipo');
select is(pg_temp.sil(7602, 960, 7615), 'NO_ESCRIBIO', 'solo a quien escribió ahí');
select is(pg_temp.sil(7602, 962, 7611), 'ES_PROPIA', 'en el live propio tampoco como Remata');
select is(pg_temp.sil(7604, 962, 7611), 'ES_DEL_EQUIPO', 'ni en el de otro del equipo');
select is(pg_temp.cuantos(), 0::bigint, 'nada quedó guardado');

select pg_temp.como(7602);
select is((select string_agg(concat_ws(':', x->>'nombre', x->>'mensajes', x->>'ultimo_texto'), ' | ' order by o)
    from jsonb_array_elements(public.personas_chat_admin(pg_temp.uid(960))->'personas') with ordinality t(x, o)),
  'N7614:2:más | N7613:1:cuatro | N7612:1:tres | N7611:2:dos', 'lo más nuevo primero, sin vendedora ni equipo');
select is(pg_temp.cod(public.personas_chat_admin(pg_temp.uid(962))), 'ES_PROPIA', 'la lista del live propio no');

-- Solo este live.
select is(pg_temp.sil(7602, 960, 7611, 'live', false, '  Insultos '), 'ok', 'silencia en el live');
select is(pg_temp.env(7611, 960) - 'error', '{"ok":false,"codigo":"SILENCIADO","hasta":null,"motivo":"Insultos"}'::jsonb, 'no puede escribir');
select is(pg_temp.cod(pg_temp.env(7611, 961)), 'ok', 'en otro live sí');
select is(pg_temp.cod(pg_temp.env(7612, 960)), 'ok', 'las demás personas siguen escribiendo');
select is(pg_temp.mio(7611, 960), '{"alcance":"live","hasta":null,"motivo":"Insultos"}'::jsonb, 've por qué, no quién');
select is(pg_temp.mio(7611, 961), 'null'::jsonb, 'en otro live no corre');
select is(pg_temp.mio(7612, 960), 'null'::jsonb, 'lo de otra persona no se ve');
select pg_temp.como(null);
select is(pg_temp.cod(public.mi_silencio(pg_temp.uid(960))), 'NO_AUTORIZADO', 'sin sesión no');
select pg_temp.como(7611);
select is((select count(*) from public.live_mensajes where live_id = pg_temp.uid(960) and texto in ('uno', 'dos')), 2::bigint,
  'sigue leyendo, y sin pedirlo no se ocultó nada');
select is(pg_temp.sil(7604, 960, 7611), 'YA_SILENCIADA', 'doble toque');
select pg_temp.como(7602);
select is((select x->'silencio'->>'alcance' from jsonb_array_elements(public.personas_chat_admin(pg_temp.uid(960))->'personas') x
   where x->>'usuario_id' = pg_temp.uid(7611)::text), 'live', 'la lista lo marca');

-- Un general se suma sin cerrar el del live; uno más largo reemplaza.
select is(pg_temp.sil(7602, 960, 7611, '24h', false, 'Un día'), 'ok', 'general sobre el del live');
select is(pg_temp.mio(7611, 960)->>'motivo', 'Un día', 'informa el general');
select isnt(pg_temp.id_de(7611, false), null, 'el del live sigue');
select is(pg_temp.sil(7602, 960, 7611, '24h'), 'YA_SILENCIADA', 'el mismo plazo no');
select is(pg_temp.sil(7602, 961, 7611, 'live'), 'YA_SILENCIADA', 'con un general, uno de live no');
select is(pg_temp.env(7611, 961)->>'codigo', 'SILENCIADO', 'el general vale en todos');
select isnt(pg_temp.env(7611, 961)->>'hasta', null, 'y dice hasta cuándo');
create temporary table viejo on commit drop as select pg_temp.id_de(7611, true) as id;
select is(pg_temp.sil(7602, 960, 7611, '7d', false, 'Una semana'), 'ok', 'uno más largo');
select is(pg_temp.sil(7602, 960, 7611, '24h'), 'YA_SILENCIADA', 'uno más corto no');
select is(pg_temp.lev(7602, (select id from viejo)), 'ESTADO_INVALIDO', 'el reemplazado no se levanta');

-- La ficha.
create temporary table fi on commit drop as select pg_temp.ficha(7604, 7611) as f;
select is((select (f->'cuenta'->'silencio') - 'id' - 'desde' - 'hasta' from fi),
  '{"alcance":"todos","live_titulo":null,"motivo":"Una semana","por":"Persona 7602"}'::jsonb, 'el que corre');
select is((select f->'cuenta'->>'silencios_30d' from fi), '2', 'el reemplazado no cuenta dos veces');
select is((select count(*) from fi, jsonb_array_elements(f->'historial') h where h->>'accion' = 'persona_silenciada'), 3::bigint, 'en su historial');
select ok(not (pg_temp.ficha(7603, 7611)->'cuenta' ?| array['silencio', 'silencios_30d']), 'pagos no ve el silencio');
select is(pg_temp.ficha(7603, 7611)->'historial', '[]'::jsonb, 'ni el motivo en el historial');

-- Levantar y vencer.
select is(pg_temp.lev(7602, pg_temp.id_de(7611, true), repeat('a', 501)), 'MOTIVO_INVALIDO', 'motivo hasta 500');
create temporary table gen on commit drop as select pg_temp.id_de(7611, true) as id;
select is(pg_temp.lev(7604, (select id from gen)), 'ok', 'levanta sin motivo');
select is(pg_temp.lev(7604, (select id from gen)), 'ok', 'repetir no es error');
select is(pg_temp.mio(7611, 960)->>'alcance', 'live', 'queda el del live');
select is(pg_temp.ficha(7602, 7611)->'cuenta'->'silencio'->>'live_titulo', 'Live Uno', 'la ficha lo nombra');
select is(pg_temp.lev(7602, pg_temp.id_de(7611, false), 'Se disculpó'), 'ok', 'levanta el del live');
select is(pg_temp.cod(pg_temp.env(7611, 960)), 'ok', 'vuelve a escribir');
select is(pg_temp.lev(7602, pg_temp.uid(1)), 'NO_ENCONTRADA', 'uno que no existe');
select is(pg_temp.sil(7602, 960, 7612, '24h'), 'ok', 'otra persona, un día');
select pg_temp.vencer(7612);
select is(pg_temp.mio(7612, 960), 'null'::jsonb, 'vencido no corre');
select is(pg_temp.cod(pg_temp.env(7612, 960)), 'ok', 'y escribe');
select is(pg_temp.lev(7602, pg_temp.id_de(7612, true)), 'ESTADO_INVALIDO', 'no se levanta lo vencido');
select is(pg_temp.sil(7602, 960, 7612, '24h'), 'ok', 'se puede silenciar de nuevo');

-- Ocultar sus mensajes.
select pg_temp.como(7612);
select is(pg_temp.cod(public.denunciar('mensaje', pg_temp.uid(608), 'insultos')), 'ok', 'denuncian un mensaje');
select is(pg_temp.sil(7602, 960, 7614, 'live', true, 'Fuera'), 'ok', 'silencia y oculta');
select pg_temp.como(7612);
select is((select count(*) from public.live_mensajes where id in (pg_temp.uid(608), pg_temp.uid(609))), 0::bigint, 'nadie los ve');
select ok((select mensajes_ocultos @> array[pg_temp.uid(608), pg_temp.uid(609)] from public.lives where id = pg_temp.uid(960)), 'las pantallas se enteran por el live');
select is(pg_temp.cod(public.denunciar('mensaje', pg_temp.uid(609), 'insultos')), 'NO_ENCONTRADA', 'lo ocultado no se denuncia');
select pg_temp.como(7602);
select is(public.denuncia_admin('mensaje', pg_temp.uid(608))->>'codigo', 'NO_ENCONTRADA', 'su denuncia se cerró');
select is(public.denuncia_admin('mensaje', pg_temp.uid(608), (public.denuncia_admin('mensaje', pg_temp.uid(608))->>'resolucion_id')::uuid)
  ->'denuncia'->'resolucion'->>'accion', 'mensaje_ocultado', 'como ocultado');
select is(pg_temp.cod(public.ocultar_mensaje_live_admin(pg_temp.uid(609), 'Otra vez')), 'ok', 'ocultar lo ya oculto responde bien');
select is(pg_temp.eventos(609), '', 'y no suma otro aviso');
select pg_temp.como(7614);
select is(public.mis_avisos_remata()->'avisos', '[]'::jsonb, 'sin un aviso por mensaje');

-- Desde Denuncias.
select pg_temp.como(7615);
select is(pg_temp.cod(public.denunciar('mensaje', pg_temp.uid(605), 'insultos')), 'ok', 'denuncian');
select is(pg_temp.cod(public.denunciar('mensaje', pg_temp.uid(603), 'insultos')), 'ok', 'uno de quien vende');
select pg_temp.como(7602);
select is(public.denuncia_admin('mensaje', pg_temp.uid(605))->'denuncia'->'medidas', '["ocultar","silenciar","revisar_cuenta"]'::jsonb, 'suma silenciar');
select is(public.denuncia_admin('mensaje', pg_temp.uid(603))->'denuncia'->'medidas' ? 'silenciar', false, 'a quien vende en su live no');
select is(pg_temp.cod(public.resolver_denuncias('mensaje', pg_temp.uid(603), 'silenciar', 'x')), 'ESTADO_INVALIDO', 'ni llamando directo');
select is(pg_temp.cod(public.resolver_denuncias('mensaje', pg_temp.uid(605), 'silenciar', 'Insultó')), 'ok', 'silencia desde la denuncia');
select is(pg_temp.mio(7613, 961) - 'hasta', '{"alcance":"todos","motivo":"Insultó"}'::jsonb, '24 horas en todos');
select ok((pg_temp.mio(7613, 961)->>'hasta')::timestamptz between now() + interval '23 hours' and now() + interval '25 hours', 'un día');
select is((select count(*) from public.live_mensajes where id = pg_temp.uid(605)), 0::bigint, 'y oculta el mensaje');
select pg_temp.como(7602);
select is(public.denuncia_admin('mensaje', pg_temp.uid(605), (public.denuncia_admin('mensaje', pg_temp.uid(605))->>'resolucion_id')::uuid)
  ->'denuncia'->'resolucion'->>'accion', 'persona_silenciada', 'cierra como silenciada');
select is(pg_temp.eventos(7613), 'silencio/persona_silenciada:Insultó', 'queda registrado');

-- Historial.
select pg_temp.como(7604);
select is((select sobre || ' ' || actor_nombre from public.historial_admin(null, 'persona_silenciada') limit 1), '@sile_7613 Persona 7602', 'dice sobre quién');
select is((select count(*) from public.historial_admin(null, 'silencio_levantado')), 2::bigint, 'y lo levantado');
select pg_temp.como(7601);
select ok((select count(*) from public.historial_admin(null, 'persona_silenciada')) > 0, 'el dueño lo ve');
select pg_temp.como(7603);
select is((select count(*) from public.historial_admin(null, 'persona_silenciada')), 0::bigint, 'pagos no');

-- Al equipo solo el Dueño, y quien queda silenciado no ve quién fue.
select is(pg_temp.sil(7601, 960, 7604, '24h'), 'ok', 'el dueño silencia a alguien del equipo');
select pg_temp.como(7604);
select is((select count(*) from public.historial_admin(null, 'persona_silenciada') where objetivo_id = pg_temp.uid(7604)), 0::bigint, 'no en el historial');
select ok(not (pg_temp.ficha(7604, 7604)->'cuenta' ? 'silencio'), 'ni en su ficha');
select is(pg_temp.ficha(7604, 7604)->'historial', '[]'::jsonb, 'ni en el historial de su ficha');
select is(pg_temp.mio(7604, 960)->>'motivo', 'Insultos', 'pero sabe por qué');
select is(pg_temp.lev(7604, pg_temp.id_de(7604, true)), 'ES_PROPIA', 'y no se lo levanta');

-- El de un live termina con el live; el general sigue.
reset role;
update public.lives set estado = 'finalizado', finalizado_en = now() where id = pg_temp.uid(960);
set local role authenticated;
select is(pg_temp.mio(7614, 960), 'null'::jsonb, 'terminado el live no corre');
select is(pg_temp.ficha(7602, 7614)->'cuenta'->'silencio', 'null'::jsonb, 'ni en la ficha');
select is(pg_temp.lev(7602, pg_temp.id_de(7614, false)), 'ESTADO_INVALIDO', 'ni se levanta');
select is(pg_temp.mio(7613, 961)->>'alcance', 'todos', 'el general sigue');
select is(pg_temp.sil(7602, 960, 7611, 'live'), 'ESTADO_INVALIDO', 'en un live terminado, solo de este no');
select is(pg_temp.sil(7602, 960, 7611, '24h'), 'ok', 'uno general sí');

select * from finish();
rollback;
