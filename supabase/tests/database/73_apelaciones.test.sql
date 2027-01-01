-- Apelaciones: una por decisión, quién la responde, fotos privadas y qué queda después.
begin;
select no_plan();

-- 7301 dueño, 7302 moderador, 7303 pagos, 7304 otro dueño; 7310 en revisión, 7311 cerrada, 7312 habilitada,
-- 7313 y 7314 para las carreras.
create function pg_temp.uid(n int) returns uuid language sql immutable as
  $f$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
insert into auth.users(id, email, phone_confirmed_at) select pg_temp.uid(n), 'ap' || n || '@test.local', now() from generate_series(7301, 7315) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre_usuario, email)
select pg_temp.uid(n), '7330' || n, 'Persona Apela' || n, 'apela_' || n, case when n = 7310 then 'rodri@correo.example' end from generate_series(7301, 7315) n;
insert into moderacion.administradores(usuario_id, niveles) values
  (pg_temp.uid(7301), '{dueno}'), (pg_temp.uid(7302), '{moderador}'), (pg_temp.uid(7303), '{pagos}'), (pg_temp.uid(7304), '{dueno}');
create function pg_temp.como(n int) returns void language sql as $f$
  select set_config('request.jwt.claims',
    case when n is null then '{}' else json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text end, true);
$f$;
create function pg_temp.con(n int, consulta text) returns jsonb language plpgsql as $f$
declare v jsonb;
begin
  perform pg_temp.como(n);
  execute 'select to_jsonb(' || consulta || ')' into v;
  return v;
end $f$;
create function pg_temp.cod(v jsonb) returns text language sql immutable as
  $f$ select case when (v->>'ok')::boolean then 'ok' else v->>'codigo' end $f$;
create function pg_temp.foto(n int, f int) returns text language sql immutable as
  $f$ select pg_temp.uid(n) || '/' || pg_temp.uid(f) || '.jpg' $f$;
-- Con la decisión que la persona ve.
create function pg_temp.apelar(n int, p_texto text default 'Los equipos funcionan y tengo la factura.',
  p_correo text default 'Rodri@Correo.example ', p_fotos text[] default '{}') returns text language plpgsql as $f$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.enviar_apelacion((public.mi_apelacion()->>'decision_id')::bigint, p_texto, p_correo, p_fotos));
end $f$;
create function pg_temp.apelacion(n int) returns uuid language sql security definer as
  $f$ select id from moderacion.apelaciones where usuario_id = pg_temp.uid(n) order by decision_id desc limit 1 $f$;
create function pg_temp.responder(quien int, n int, si boolean, t text default 'Lo revisamos.') returns text language plpgsql as $f$
begin
  perform pg_temp.como(quien);
  return pg_temp.cod(public.responder_apelacion(pg_temp.apelacion(n), si, t));
end $f$;
create function pg_temp.pendientes(quien int) returns text language plpgsql as $f$
begin
  perform pg_temp.como(quien);
  return (select coalesce(string_agg(x->>'usuario', ' ' order by ord), '')
            from jsonb_array_elements(public.apelaciones_admin()->'apelaciones') with ordinality t(x, ord));
end $f$;
create function pg_temp.eventos(n int) returns text language sql security definer as $f$
  select coalesce(string_agg(objetivo_tipo || '/' || accion || ':' || motivo, ' | ' order by id), '') from moderacion.eventos where objetivo_id = pg_temp.uid(n);
$f$;

-- Permisos.
create temporary table firmas(f text) on commit drop;
insert into firmas values ('public.mi_apelacion()'), ('public.enviar_apelacion(bigint,text,text,text[])'),
  ('public.apelaciones_admin(boolean)'), ('public.apelacion_admin(uuid)'), ('public.responder_apelacion(uuid,boolean,text)');
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute'), 'solo authenticated: ' || f) from firmas;
select ok(has_function_privilege('service_role', 'public.apelaciones_huerfanas(integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.apelaciones_huerfanas(integer)', 'execute'), 'la limpieza, solo el servidor');
select ok(not has_table_privilege('authenticated', 'moderacion.apelaciones', 'select')
  and not has_table_privilege('service_role', 'moderacion.apelaciones', 'select'), 'la tabla no se lee directo');

set local role authenticated;
select is(pg_temp.con(7302, format('public.moderar_cuenta(%L, ''en_revision'', ''No encienden'')', pg_temp.uid(7310))), 'true', 'el moderador pone en revisión');
select is(pg_temp.con(7301, format('public.moderar_cuenta(%L, ''baneada'', ''No devolvió la plata'')', pg_temp.uid(7311))), 'true', 'el dueño cierra');

-- Lo que ve la persona.
select is(public.mi_apelacion() - 'correo', '{"ok":true,"decision_id":null,"accion":null,"motivo":null,"puede_apelar":false,"apelacion":null}'::jsonb, 'habilitada: nada para apelar');
select is(pg_temp.apelar(7312), 'CUENTA_HABILITADA', 'habilitada no apela');
select is(pg_temp.con(7310, 'public.mi_apelacion()') - 'decision_id',
  '{"ok":true,"accion":"en_revision","motivo":"No encienden","puede_apelar":true,"correo":"rodri@correo.example","apelacion":null}'::jsonb, 'en revisión puede, con su correo puesto');
select is(pg_temp.con(7311, 'public.mi_apelacion()')->>'correo', null, 'sin correo guardado viene vacío');
select is(pg_temp.cod(pg_temp.con(null, 'public.mi_apelacion()')), 'NO_AUTORIZADO', 'sin sesión');

-- Fotos.
select pg_temp.como(7310);
select lives_ok($$insert into storage.objects(bucket_id, name) select 'apelaciones', pg_temp.foto(7310, f) from generate_series(1, 4) f$$, 'sube con la cuenta restringida');
select throws_ok($$insert into storage.objects(bucket_id, name) values ('apelaciones', pg_temp.foto(7311, 1))$$, '42501', null, 'no en carpeta ajena');
select throws_ok($$insert into storage.objects(bucket_id, name) values ('apelaciones', pg_temp.uid(7310) || '/factura.jpg')$$, '42501', null, 'ni con otro nombre');
select pg_temp.como(7312);
select throws_like($$insert into storage.objects(bucket_id, name) values ('apelaciones', pg_temp.foto(7312, 1))$$, 'No podés subir esta foto.', 'habilitada no sube');

-- Envío: rechazos.
select is(pg_temp.apelar(7310, repeat('a', 19) || '   '), 'TEXTO_INVALIDO', 'corto, sin contar espacios de las puntas');
select is(pg_temp.apelar(7310, repeat('ñ', 1001)), 'TEXTO_INVALIDO', 'largo');
select is(pg_temp.apelar(7310, null), 'TEXTO_INVALIDO', 'sin texto');
select is(pg_temp.apelar(7310, p_correo => c), 'CORREO_INVALIDO', 'correo: ' || coalesce(c, 'nada')) from unnest(array['rodri', 'a@b', 'a b@c.d']) c;
select is(pg_temp.apelar(7310, p_fotos => f), 'FOTOS_INVALIDAS', 'fotos: ' || f::text) from (values
  (array[pg_temp.foto(7310, 1), pg_temp.foto(7310, 2), pg_temp.foto(7310, 3), pg_temp.foto(7310, 4)]),
  (array[pg_temp.foto(7310, 1), pg_temp.foto(7310, 1)]), (array[pg_temp.foto(7310, 9)]), (array[pg_temp.foto(7311, 1)]), (array[null::text])) t(f);
reset role;
update storage.objects set created_at = now() - interval '13 hours' where name = pg_temp.foto(7310, 4);
set local role authenticated;
select is(pg_temp.apelar(7310, p_fotos => array[pg_temp.foto(7310, 4)]), 'FOTOS_INVALIDAS', 'vieja: la limpieza podría borrarla');
select is(pg_temp.cod(pg_temp.con(7310, $$public.enviar_apelacion(0, repeat('a', 30), 'a@b.co')$$)), 'DECISION_CAMBIO', 'otra decisión que la leída');
select is(pg_temp.cod(pg_temp.con(7310, $$public.enviar_apelacion(null, repeat('a', 30), 'a@b.co')$$)), 'DECISION_CAMBIO', 'o ninguna');

-- Envío.
select is(pg_temp.apelar(7310, p_fotos => array[pg_temp.foto(7310, 1), pg_temp.foto(7310, 2)]), 'ok', 'apela');
select is(pg_temp.apelar(7310), 'YA_APELADA', 'una sola vez');
select is(pg_temp.con(7310, 'public.mi_apelacion()')->'puede_apelar', 'false', 'ya no puede');
select is((public.mi_apelacion()->'apelacion') - 'creado_en', jsonb_build_object('estado', 'pendiente', 'texto', 'Los equipos funcionan y tengo la factura.',
  'correo', 'rodri@correo.example', 'fotos', jsonb_build_array(pg_temp.foto(7310, 1), pg_temp.foto(7310, 2)), 'respuesta', null, 'respondida_en', null), 've lo que mandó');
select throws_like($$insert into storage.objects(bucket_id, name) values ('apelaciones', pg_temp.foto(7310, 5))$$, 'No podés subir esta foto.', 'apelada, no sube más');
select is(pg_temp.apelar(7311, p_correo => ' '), 'ok', 'la cerrada también apela, y sin correo');
select is(public.mi_apelacion()->'apelacion'->'correo', 'null', 'queda sin correo');

-- Quién ve las fotos.
create function pg_temp.ve(n int) returns int language plpgsql as $f$
begin perform pg_temp.como(n); return (select count(*) from storage.objects where bucket_id = 'apelaciones'); end $f$;
select is(pg_temp.ve(n), v, 'fotos que ve ' || n) from (values (7310, 2), (7301, 2), (7302, 2), (7303, 0), (7311, 0), (7312, 0)) t(n, v);
set local role anon;
select is((select count(*)::int from storage.objects where bucket_id = 'apelaciones'), 0, 'sin sesión, ninguna');
set local role authenticated;

-- El panel, según el nivel.
reset role;
update moderacion.apelaciones set creado_en = now() - interval '2 days' where usuario_id = pg_temp.uid(7311);
set local role authenticated;
select is(pg_temp.pendientes(7301), 'apela_7311 apela_7310', 'Dueño: primero la que más espera');
select is(pg_temp.pendientes(7302), 'apela_7311 apela_7310', 'Moderador: las dos');
select is(pg_temp.cod(pg_temp.con(q, f)), 'NO_AUTORIZADO', q || ' no: ' || f) from unnest(array[7303, 7310, 7312]) q
  cross join unnest(array['public.apelaciones_admin()', 'public.apelaciones_admin(true)', 'public.apelacion_admin(pg_temp.apelacion(7310))',
    $$public.responder_apelacion(pg_temp.apelacion(7310), true, 'x')$$]) f;
select is(pg_temp.con(7302, 'public.pendientes_admin()')->'apelaciones'->>'total', '2', 'suma en Inicio');
select isnt(public.pendientes_admin()->'apelaciones'->>'desde', null, 'con la más vieja');
select is(pg_temp.con(7303, 'public.pendientes_admin()')->'apelaciones', null, 'pero no para Pagos');

select is((pg_temp.con(7302, 'public.apelacion_admin(pg_temp.apelacion(7310))')->'apelacion') - 'id' - 'usuario_id' - 'creado_en' - 'decision' - 'fotos',
  '{"nombre":"Persona Apela7310","usuario":"apela_7310","cuenta":"en_revision","texto":"Los equipos funcionan y tengo la factura.",
    "ventas":0,"reclamos":0,"verificada":false,"anteriores":{"revisiones":0,"cierres":0},"estado":"pendiente","respuesta":null,
    "respondida_en":null,"respondida_por":null,"es_mi_respuesta":false,"puede_responder":true,"solo_dueno":false}'::jsonb, 'detalle, sin el correo');
select is((public.apelacion_admin(pg_temp.apelacion(7310))->'apelacion'->'decision') - 'creado_en',
  '{"accion":"en_revision","motivo":"No encienden","por":"Persona Apela7302","es_propia":true}'::jsonb, 'avisa que la decisión fue propia');
select is((select jsonb_build_array(a->'puede_responder', a->'solo_dueno') from (select public.apelacion_admin(pg_temp.apelacion(7311))->'apelacion' a) t),
  '[false,true]'::jsonb, 'cerrada: el moderador la lee');
select is((select jsonb_build_array(a->'puede_responder', a->'solo_dueno', a->'decision'->'es_propia') from
  (select pg_temp.con(7304, 'public.apelacion_admin(pg_temp.apelacion(7311))')->'apelacion' a) t), '[true,false,false]'::jsonb, 'el Dueño la responde');
select is(pg_temp.cod(pg_temp.con(7302, format('public.apelacion_admin(%L)', pg_temp.uid(1)))), 'NO_ENCONTRADA', 'no existe');

-- Responder: rechazos.
select is(pg_temp.responder(7302, 7310, true, t), 'RESPUESTA_INVALIDA', 'respuesta obligatoria') from unnest(array['  ', null, repeat('a', 501)]) t;
select is(pg_temp.responder(7302, 7310, null), 'RESPUESTA_INVALIDA', 'sin decisión');
select is(pg_temp.responder(7302, 7311, true), 'SOLO_DUENO', 'cerrada: el moderador no la habilita');
select is(pg_temp.responder(7302, 7311, false), 'SOLO_DUENO', 'ni la mantiene');
select is(pg_temp.cod(pg_temp.con(7302, format('public.responder_apelacion(%L, true, ''x'')', pg_temp.uid(1)))), 'NO_ENCONTRADA', 'no existe');

-- Mantener.
select is(pg_temp.responder(7304, 7311, false, ' La factura es de otro equipo. '), 'ok', 'mantiene');
select is(pg_temp.responder(7304, 7311, false, 'La factura es de otro equipo.'), 'ok', 'el mismo envío repetido');
select is(pg_temp.responder(7304, 7311, true, 'La factura es de otro equipo.'), 'YA_RESPONDIDA', 'otra respuesta, no');
select is(pg_temp.responder(7301, 7311, false, 'La factura es de otro equipo.'), 'YA_RESPONDIDA', 'ni otra persona');
select is(pg_temp.eventos(7311), 'cuenta/baneada:No devolvió la plata | apelacion/apelacion_mantenida:La factura es de otro equipo.', 'un solo evento, aparte');
select is((select jsonb_build_array(x->'puede_apelar', x->'apelacion'->'estado', x->'apelacion'->'respuesta') from
  (select pg_temp.con(7311, 'public.mi_apelacion()') x) t), '[false,"mantenida","La factura es de otro equipo."]'::jsonb, 'la persona lee la respuesta y no puede apelar otra vez');
select is(pg_temp.apelar(7311), 'YA_APELADA', 'no hay segunda vuelta');
select is(public.mi_situacion_remata()->'cuenta'->>'motivo', 'No devolvió la plata', 'el motivo sigue siendo el de la decisión');
select is(pg_temp.con(7301, format('public.cuenta_admin(%L)', pg_temp.uid(7311)))->'historial'->0->>'accion', 'apelacion_mantenida', 'queda en el historial de la cuenta');
select is(pg_temp.con(7302, $$(select h.sobre || ':' || h.motivo from public.historial_admin() h where h.accion = 'apelacion_mantenida')$$) #>> '{}',
  '@apela_7311:La factura es de otro equipo.', 'y en el general, que también ve el Moderador');

-- Habilitar.
select is(pg_temp.responder(7302, 7310, true, 'La factura es correcta.'), 'ok', 'habilita');
select is(pg_temp.eventos(7310), 'cuenta/en_revision:No encienden | cuenta/reactivar:La factura es correcta.', 'como reactivar, con la respuesta');
select is(pg_temp.con(7310, 'public.mi_cuenta_remata_habilitada()'), 'true', 'la cuenta vuelve');
select is((select jsonb_build_array(x->'puede_apelar', x->'apelacion'->'estado', x->'apelacion'->'respuesta') from
  (select public.mi_apelacion() x) t), '[false,"habilitada","La factura es correcta."]'::jsonb, 'y lee la respuesta');
select is(pg_temp.pendientes(7301), '', 'sin pendientes');
select is((select string_agg(x->>'usuario' || '=' || (x->>'estado'), ' ' order by x->>'usuario') from
  jsonb_array_elements(pg_temp.con(7302, 'public.apelaciones_admin(true)')->'apelaciones') x), 'apela_7310=habilitada apela_7311=mantenida', 'las dos en respondidas');
select is((select jsonb_build_array(a->'respondida_por', a->'es_mi_respuesta', a->'puede_responder', a->'cuenta') from
  (select public.apelacion_admin(pg_temp.apelacion(7310))->'apelacion' a) t), '["Persona Apela7302",true,false,"habilitada"]'::jsonb, 'dice quién respondió');

-- Una decisión nueva se puede apelar; la anterior queda cerrada.
select is(pg_temp.con(7302, format('public.moderar_cuenta(%L, ''en_revision'', ''Otra queja'')', pg_temp.uid(7310))), 'true', 'otra decisión');
select is(pg_temp.con(7310, 'public.mi_apelacion()')->'apelacion', 'null', 'empieza de cero');
select is(pg_temp.apelar(7310, p_fotos => array[pg_temp.foto(7310, 1)]), 'FOTOS_INVALIDAS', 'sin reusar fotos de la otra');
select is(pg_temp.apelar(7310), 'ok', 'apela la nueva');
select is(pg_temp.con(7302, 'public.apelacion_admin(pg_temp.apelacion(7310))')->'apelacion'->'anteriores', '{"revisiones":1,"cierres":0}'::jsonb, 'cuenta la anterior');

-- Decisión que cambia con la apelación esperando.
select is(pg_temp.con(7301, format('public.moderar_cuenta(%L, ''baneada'', ''Cerrada del todo'')', pg_temp.uid(7310))), 'true', 'la cierran mientras espera');
select is(pg_temp.pendientes(7301), '', 'sale de pendientes');
select is(pg_temp.con(7301, 'public.pendientes_admin()')->'apelaciones'->>'total', '0', 'y del conteo');
select is(pg_temp.responder(7301, 7310, true), 'REEMPLAZADA', 'responder la vieja no reabre la cuenta');
select is(pg_temp.con(7301, 'public.apelacion_admin(pg_temp.apelacion(7310))')->'apelacion'->>'estado', 'reemplazada', 'dice que hubo otra');
select is(pg_temp.con(7310, 'public.mi_apelacion()')->'puede_apelar', 'true', 'la nueva se puede apelar');
select is(pg_temp.apelar(7310), 'ok', 'la apela');
select is(pg_temp.con(7301, format('public.moderar_cuenta(%L, ''reactivar'', ''Error nuestro'')', pg_temp.uid(7310))), 'true', 'la reactivan desde Cuentas');
select is(pg_temp.responder(7301, 7310, false), 'REEMPLAZADA', 'ya no hay qué responder');
select is(pg_temp.con(7310, 'public.mi_apelacion()')->'apelacion', 'null', 'no dice que aceptamos la apelación');

-- Habilitada por apelación y después otra vuelta desde Cuentas: la respuesta vieja no reaparece.
select is(pg_temp.con(7301, format('public.moderar_cuenta(%L, ''en_revision'', ''Uno'')', pg_temp.uid(7313))), 'true', 'en revisión');
select is(pg_temp.apelar(7313), 'ok', 'apela');
reset role;
insert into moderacion.administradores(usuario_id, niveles) values (pg_temp.uid(7313), '{moderador}');
set local role authenticated;
select is(pg_temp.responder(7301, 7313, true), 'ES_DEL_EQUIPO', 'como moderar_cuenta: no sobre alguien del equipo');
select is(pg_temp.con(7301, 'public.apelacion_admin(pg_temp.apelacion(7313))')->'apelacion'->'puede_responder', 'false', 'y no ofrece los botones');
select is(pg_temp.cod(pg_temp.con(7313, 'public.apelaciones_admin()')), 'NO_AUTORIZADO', 'restringida no usa el panel');
reset role;
delete from moderacion.administradores where usuario_id = pg_temp.uid(7313);
set local role authenticated;
select is(pg_temp.responder(7301, 7313, true), 'ok', 'afuera del equipo, sí');
select is(pg_temp.con(7301, format('public.moderar_cuenta(%L, ''en_revision'', ''Dos'')', pg_temp.uid(7313))), 'true', 'otra vez');
select is(pg_temp.con(7301, format('public.moderar_cuenta(%L, ''reactivar'', ''Listo'')', pg_temp.uid(7313))), 'true', 'y afuera');
select is(pg_temp.con(7313, 'public.mi_apelacion()')->'apelacion', 'null', 'no muestra la respuesta vieja');

-- Limpieza: solo lo que nadie usó y tiene más de un día.
reset role;
select is((select count(*)::int from public.apelaciones_huerfanas()), 0, 'recién subidas, se esperan');
update storage.objects set created_at = now() - interval '25 hours' where bucket_id = 'apelaciones';
select results_eq('select * from public.apelaciones_huerfanas() order by 1', $$select pg_temp.foto(7310, f) from generate_series(3, 4) f$$, 'las usadas se quedan');
delete from net.http_request_queue;
delete from vault.secrets where name in ('pagos_limpieza_url', 'pagos_limpieza_secret');
select vault.create_secret('http://web.invalid/api/pagos/limpieza', 'pagos_limpieza_url');
select vault.create_secret('secreto-de-prueba-de-32-caracteres!!', 'pagos_limpieza_secret');
select moderacion.avisar_limpieza_pagos();
select is((select count(*)::int from net.http_request_queue), 1, 'avisa a la web para borrarlas');

select * from finish();
rollback;
