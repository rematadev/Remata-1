-- Corregir una publicación: permisos, cada código, avisos, lo que queda fijo y los dos huecos.
begin;
select no_plan();

-- 7801 dueño, 7802 moderador, 7803 pagos, 7804 moderador que además vende; 7810 vende, 7811 y 7812 pujan, 7816 se restringe.
create function pg_temp.uid(n int) returns uuid language sql immutable as
  $f$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
insert into auth.users(id, email, phone_confirmed_at) select pg_temp.uid(n), 'cp' || n || '@test.local', now() from generate_series(7801, 7816) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre_usuario)
select pg_temp.uid(n), '7380' || n, 'Persona ' || n, 'corr_' || n from generate_series(7801, 7816) n;
insert into moderacion.administradores(usuario_id, niveles) values
  (pg_temp.uid(7801), '{dueno}'), (pg_temp.uid(7802), '{moderador}'), (pg_temp.uid(7803), '{pagos}'), (pg_temp.uid(7804), '{moderador}');

-- Foto i del vendedor 7810: ruta, dirección pública y archivo guardado.
create function pg_temp.ruta(i int) returns text language sql immutable as
  $f$ select pg_temp.uid(7810) || '/' || pg_temp.uid(i) || '.jpg' $f$;
create function pg_temp.url(i int) returns text language sql immutable as
  $f$ select 'https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/' || pg_temp.ruta(i) $f$;
insert into storage.objects(bucket_id, name, owner_id, created_at)
select 'fotos-productos', pg_temp.ruta(i), pg_temp.uid(7810)::text,
  now() - case when i = 3 then interval '1 hour' else interval '2 days' end from generate_series(1, 30) i;
insert into storage.objects(bucket_id, name, owner_id) values ('fotos-productos', pg_temp.ruta(31), pg_temp.uid(7810)::text);

-- Producto n y subasta n + 1000, con las fotos dadas.
create function pg_temp.subasta(n int, v int default 7810, fotos int[] default '{1,2,3}', horas int default 24) returns void
language plpgsql as $f$
begin
  insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, descripcion, condicion, estado, precio_base, fotos)
  values (pg_temp.uid(n), pg_temp.uid(v), 'otros', 'otros-otros', 'Reloj ' || n || ' llamame', 'Descripción larga', 'buen_estado',
    'en_subasta', 10, coalesce((select jsonb_agg(pg_temp.url(f) order by o) from unnest(fotos) with ordinality u(f, o)), '[]'));
  insert into public.subastas(id, producto_id, vendedor_id, estado, precio_actual, inicia_en, finaliza_en)
  values (pg_temp.uid(n + 1000), pg_temp.uid(n), pg_temp.uid(v), 'activa', 10,
    now() - interval '48 hours', now() + make_interval(hours => horas));
end $f$;
create function pg_temp.como(n int) returns void language sql as $f$
  select set_config('request.jwt.claims',
    case when n is null then '{}' else json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated', 'iss', 'https://proyecto.supabase.co/auth/v1')::text end, true);
$f$;
create function pg_temp.cod(v jsonb) returns text language sql immutable as
  $f$ select case when (v->>'ok')::boolean then 'ok' else v->>'codigo' end $f$;
create function pg_temp.pujar(n int, quien int, monto numeric) returns text language plpgsql as $f$
declare v jsonb;
begin
  perform pg_temp.como(quien);
  v := public.procesar_puja(pg_temp.uid(n + 1000), pg_temp.uid(quien), monto);
  return case when (v->>'ok')::boolean then 'ok' else v->>'error' end;
end $f$;
create function pg_temp.ficha(n int, quien int default 7802) returns jsonb language plpgsql as $f$
begin perform pg_temp.como(quien); return public.publicacion_admin(pg_temp.uid(n + 1000))->'publicacion'; end $f$;
create function pg_temp.corregir(n int, titulo text default null, descripcion text default null, cat text default null,
  sub text default null, fotos text[] default null, quien int default 7802, motivo text default 'Sin celulares',
  leido text default null) returns jsonb language plpgsql as $f$
declare v_leido text := coalesce(leido, pg_temp.ficha(n, 7801)->>'leido');
begin
  perform pg_temp.como(quien);
  return public.corregir_publicacion_admin(pg_temp.uid(n + 1000), titulo, descripcion, cat, sub, fotos, motivo, v_leido);
end $f$;
create function pg_temp.producto(n int) returns public.productos language sql security definer as
  $f$ select * from public.productos where id = pg_temp.uid(n) $f$;
create function pg_temp.aviso(n int, quien int) returns text language sql security definer as $f$
  select mensaje from public.avisos_postores where subasta_id = pg_temp.uid(n + 1000) and usuario_id = pg_temp.uid(quien);
$f$;
create function pg_temp.retiradas(i int) returns bigint language sql security definer as
  $f$ select count(*) from moderacion.fotos_retiradas where ruta = pg_temp.ruta(i) $f$;
create function pg_temp.correcciones(n int) returns bigint language sql security definer as
  $f$ select count(*) from moderacion.correcciones where subasta_id = pg_temp.uid(n + 1000) $f$;
create function pg_temp.vendedor(n int, cambio text) returns text language plpgsql as $f$
declare v_hint text;
begin
  perform pg_temp.como(7810);
  execute format('update public.productos set %s where id = %L', cambio, pg_temp.uid(n));
  return 'ok';
exception when insufficient_privilege then
  get stacked diagnostics v_hint = pg_exception_hint;
  return coalesce(nullif(v_hint, ''), sqlerrm);
end $f$;

-- 201 con pujas, 202 sin pujas, 203 descripciones viejas cortas, 204 oculta, 205 cancelada, 206 vencida,
-- 207 con orden, 208 en pausa, 209 del equipo, 210 en un live con pujas, 211 hueco de fotos, 212 en un live sin pujas.
select pg_temp.subasta(n) from unnest(array[201, 202, 203, 204, 205, 207, 210, 211, 212]) n;
select pg_temp.subasta(206, 7810, '{1}', -1), pg_temp.subasta(208, 7816), pg_temp.subasta(209, 7804, '{1,2}');
update public.productos set descripcion = 'corta' where id = pg_temp.uid(203);
select is(pg_temp.pujar(n, 7811, 100), 'ok', 'puja en ' || n) from unnest(array[201, 204, 207, 208, 210, 211]) n;
select is(pg_temp.pujar(201, 7812, 200), 'ok', 'segundo postor');
insert into public.ordenes(subasta_id, producto_id, comprador_id, vendedor_id, monto, comision)
values (pg_temp.uid(1207), pg_temp.uid(207), pg_temp.uid(7811), pg_temp.uid(7810), 100, 5);
insert into public.lives(id, vendedor_id, titulo, estado) values (pg_temp.uid(900), pg_temp.uid(7810), 'Live', 'en_vivo');
insert into public.live_productos(id, live_id, producto_id, precio, orden)
values (pg_temp.uid(910), pg_temp.uid(900), pg_temp.uid(210), 500, 1),
       (pg_temp.uid(912), pg_temp.uid(900), pg_temp.uid(212), 500, 2);

-- Permisos.
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute'), 'solo authenticated: ' || f)
  from unnest(array['public.publicacion_admin(uuid)',
    'public.corregir_publicacion_admin(uuid,text,text,text,text,text[],text,text)']) f;
select ok(has_function_privilege(r, 'public.correccion_publica(uuid)', 'execute'), r || ' lee la fecha')
  from unnest(array['anon', 'authenticated']) r;
select ok(not has_table_privilege(r, 'moderacion.correcciones', p), 'sin acceso directo: ' || r || ' ' || p)
  from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['select', 'insert', 'update', 'delete']) p;

set local role authenticated;

-- Hueco 2: con pujas, ni desde el live.
select pg_temp.como(7810);
select is(pg_temp.cod(public.editar_producto_live(pg_temp.uid(910), 500, 'Otra descripción con pujas')), 'CON_PUJAS',
  'con pujas la descripción no cambia desde el live');
select is((pg_temp.producto(210)).descripcion, 'Descripción larga', 'sigue igual');
select is(pg_temp.cod(public.editar_producto_live(pg_temp.uid(910), 600, E' Descripción larga \r\n')), 'ok',
  'la misma descripción deja cambiar el precio');
select is(pg_temp.cod(public.actualizar_precio_live(pg_temp.uid(910), 700)), 'ok', 'solo el precio sigue igual');
select is(pg_temp.cod(public.editar_producto_live(pg_temp.uid(912), 500, 'Nueva sin pujas todavía')), 'ok', 'sin pujas sí cambia');

-- Hueco 1: con pujas, las fotos no.
select is(pg_temp.vendedor(211, format('fotos = %L', jsonb_build_array(pg_temp.url(31)))),
  'Con pujas ya no se puede cambiar lo publicado.', 'con pujas no cambia las fotos');
select is(pg_temp.vendedor(202, format('fotos = %L', jsonb_build_array(pg_temp.url(1), pg_temp.url(2), pg_temp.url(3)))),
  'ok', 'sin pujas las fotos siguen libres');

-- Quién puede.
select is(pg_temp.cod(pg_temp.corregir(201, 'Título nuevo', quien => q)), 'NO_AUTORIZADO', 'no corrige ' || q)
  from unnest(array[7803, 7810, 7811]) q;
select pg_temp.como(7803);
select is(pg_temp.cod(public.publicacion_admin(pg_temp.uid(1201))), 'NO_AUTORIZADO', 'pagos no abre el formulario');
select pg_temp.como(null);
select is(pg_temp.cod(public.corregir_publicacion_admin(pg_temp.uid(1201), 'Título nuevo', null, null, null, null, 'm', 'x')),
  'NO_AUTORIZADO', 'sin sesión');

select is(pg_temp.cod(pg_temp.corregir(201, 'Título nuevo', motivo => '  ')), 'MOTIVO_INVALIDO', 'pide motivo');
select pg_temp.como(7802);
select is(pg_temp.cod(public.corregir_publicacion_admin(pg_temp.uid(999), 'Título nuevo', null, null, null, null, 'm', 'x')),
  'NO_ENCONTRADA', 'subasta que no está');
select is(pg_temp.cod(public.publicacion_admin(pg_temp.uid(999))), 'NO_ENCONTRADA', 'ni el formulario');
select is(pg_temp.cod(pg_temp.corregir(209, 'Título nuevo', quien => 7804)), 'ES_PROPIA', 'la propia no');
select is(pg_temp.cod(pg_temp.corregir(209, 'Título nuevo')), 'ES_DEL_EQUIPO', 'al equipo solo el Dueño');
select is(pg_temp.ficha(209, 7804)->'puede_corregir', 'false', 'la ficha propia no ofrece corregir');

-- Formulario.
select is(pg_temp.ficha(201) - 'leido' - 'vendedor' - 'fotos', jsonb_build_object(
  'subasta_id', pg_temp.uid(1201), 'producto_id', pg_temp.uid(201), 'titulo', 'Reloj 201 llamame',
  'descripcion', 'Descripción larga', 'categoria', 'otros', 'subcategoria', 'otros-otros', 'precio', 200, 'moneda', 'BOB',
  'pujas', 2, 'postores', 2, 'estado', 'activa', 'puede_corregir', true, 'correcciones', '[]'::jsonb), 'campos del formulario');
select is(jsonb_array_length(pg_temp.ficha(201)->'fotos'), 3, 'con sus fotos');

-- Una puja nueva no es un cambio.
select set_config('cp.leido', pg_temp.ficha(201)->>'leido', true);
select is(pg_temp.pujar(201, 7811, 300), 'ok', 'entra una puja después de leer');

-- Validaciones.
select is(pg_temp.cod(pg_temp.corregir(201, 'abc')), 'TITULO_INVALIDO', 'título corto');
select is(pg_temp.cod(pg_temp.corregir(201, repeat('a', 121))), 'TITULO_INVALIDO', 'título largo');
select is(pg_temp.cod(pg_temp.corregir(201, descripcion => 'corta')), 'DESCRIPCION_INVALIDA', 'descripción corta');
select is(pg_temp.cod(pg_temp.corregir(201, descripcion => repeat('a', 2001))), 'DESCRIPCION_INVALIDA', 'descripción larga');
select is(pg_temp.cod(pg_temp.corregir(201, cat => 'electronica')), 'CATEGORIA_INVALIDA', 'no corresponden');
select is(pg_temp.cod(pg_temp.corregir(201, fotos => array[pg_temp.url(9)])), 'FOTOS_INVALIDAS', 'foto que no está');
select is(pg_temp.cod(pg_temp.corregir(201, fotos => array[pg_temp.url(1), pg_temp.url(2), pg_temp.url(3)])),
  'ULTIMA_FOTO', 'nunca la última');
select is(pg_temp.cod(pg_temp.corregir(201, ' Reloj 201 llamame ', E'Descripción larga\r\n', 'otros', 'otros-otros', '{}')),
  'SIN_CAMBIOS', 'sin cambios');
select is(pg_temp.cod(pg_temp.corregir(201, 'Reloj de acero', leido => 'vieja')), 'CAMBIO', 'cambió desde que se leyó');
select is(pg_temp.correcciones(201), 0::bigint, 'nada se guardó');
select is((pg_temp.producto(201)).titulo, 'Reloj 201 llamame', 'ni cambió');

-- Varios cambios juntos, con pujas.
select is(pg_temp.corregir(201, 'Reloj de acero', 'Reloj de acero con caja.', 'electronica', 'electronica-relojes-inteligentes',
    array[pg_temp.url(2), pg_temp.url(2)], leido => current_setting('cp.leido')),
  '{"ok":true,"avisados":2}'::jsonb, 'corrige con la marca leída antes de la puja');
select is(pg_temp.cod(pg_temp.corregir(201, 'Reloj de acero', leido => current_setting('cp.leido'))), 'CAMBIO', 'repetir no duplica');
select is(pg_temp.cod(pg_temp.corregir(201, 'Reloj de acero')), 'SIN_CAMBIOS', 'ni releyendo');
select is(pg_temp.correcciones(201), 1::bigint, 'una corrección');
select is(array[(pg_temp.producto(201)).titulo, (pg_temp.producto(201)).descripcion, (pg_temp.producto(201)).categoria_id,
    (pg_temp.producto(201)).subcategoria_id, (pg_temp.producto(201)).condicion::text, (pg_temp.producto(201)).precio_base::text],
  array['Reloj de acero', 'Reloj de acero con caja.', 'electronica', 'electronica-relojes-inteligentes', 'buen_estado', '10.00'],
  'cambió lo pedido y nada más');
select is((pg_temp.producto(201)).fotos, jsonb_build_array(pg_temp.url(1), pg_temp.url(3)), 'sin la foto quitada');
reset role;
select is((select concat_ws(' ', precio_actual, total_pujas, ganador_id = pg_temp.uid(7811), estado)
             from public.subastas where id = pg_temp.uid(1201)), '300.00 3 t activa', 'pujas y precio intactos');
set local role authenticated;
select is(pg_temp.aviso(201, q),
  'Remata corrigió el título, la descripción y la categoría y quitó una foto. Tu puja sigue en pie: mirá la publicación de nuevo antes de volver a pujar.',
  'aviso a ' || q) from unnest(array[7811, 7812]) q;
select is((pg_temp.ficha(201)->'correcciones'->0) - 'en' - 'fotos_quitadas', jsonb_build_object(
  'por', 'Persona 7802', 'motivo', 'Sin celulares',
  'antes', '{"titulo":"Reloj 201 llamame","descripcion":"Descripción larga","categoria":"otros","subcategoria":"otros-otros"}'::jsonb,
  'despues', '{"titulo":"Reloj de acero","descripcion":"Reloj de acero con caja.","categoria":"electronica","subcategoria":"electronica-relojes-inteligentes"}'::jsonb),
  'historia de la corrección');
select is(pg_temp.ficha(201)->'correcciones'->0->'fotos_quitadas'->0->>'url', pg_temp.url(2), 'con la foto quitada');

-- Un solo campo: solo eso se guarda y se avisa.
select is(pg_temp.cod(pg_temp.corregir(211, fotos => array[pg_temp.url(1), pg_temp.url(3)])), 'ok', 'quita dos fotos con pujas');
select is(pg_temp.aviso(211, 7811), 'Remata quitó 2 fotos. Tu puja sigue en pie: mirá la publicación de nuevo antes de volver a pujar.',
  'aviso solo de fotos');
select is(pg_temp.ficha(211)->'correcciones'->0->'antes', '{}'::jsonb, 'sin campos de texto');
select is(pg_temp.corregir(202, 'Reloj corregido', quien => 7801), '{"ok":true,"avisados":0}'::jsonb, 'sin pujas, el Dueño');
select is(pg_temp.ficha(202)->'correcciones'->0->'antes', '{"titulo":"Reloj 202 llamame"}'::jsonb, 'solo el título');
select is(pg_temp.cod(pg_temp.corregir(209, 'Reloj del equipo', quien => 7801)), 'ok', 'el Dueño corrige al equipo');

-- Lo viejo que no cambia no se valida.
select is(pg_temp.cod(pg_temp.corregir(203, 'Reloj 203 llamame', 'corta', 'electronica', 'electronica-otros')), 'ok',
  'una descripción vieja corta no frena la categoría');

-- Lo corregido queda fijo para quien vende.
select is(pg_temp.vendedor(202, 'titulo = ''Reloj 202 llamame'''), 'CORREGIDA_POR_REMATA', 'el título no vuelve atrás');
select is(pg_temp.vendedor(202, 'descripcion = ''Otra descripción libre'''), 'ok', 'lo no corregido sigue libre');
select is(pg_temp.vendedor(203, 'categoria_id = ''otros'', subcategoria_id = ''otros-otros'''), 'CORREGIDA_POR_REMATA', 'categoría fija');
select is(pg_temp.vendedor(201, 'descripcion = ''Vuelvo a lo de antes'''), 'CORREGIDA_POR_REMATA', 'descripción fija');
select pg_temp.como(7810);
select is(pg_temp.cod(pg_temp.corregir(212, descripcion => 'Descripción de Remata', fotos => array[pg_temp.url(3)])), 'ok', 'corrige el del live');
select pg_temp.como(7810);
select throws_ok(format('select public.editar_producto_live(%L, 500, %L)', pg_temp.uid(912), 'Por el live otra vez'),
  '42501', 'Remata corrigió esta publicación: eso ya no se puede cambiar.', 'tampoco por la función del live');
select is(pg_temp.cod(public.editar_producto_live(pg_temp.uid(912), 550, 'Descripción de Remata')), 'ok', 'el precio sí');
-- El navegador manda los saltos de línea de otra forma: no es un cambio.
select is(pg_temp.cod(pg_temp.corregir(212, descripcion => E'Primera línea\nSegunda línea')), 'ok', 'corrige en varias líneas');
select is(pg_temp.vendedor(212, $d$descripcion = E'Primera línea\r\nSegunda línea'$d$), 'ok', 'los saltos del navegador no cuentan');
select is(pg_temp.vendedor(212, $d$descripcion = E'Primera línea\nOtra línea'$d$), 'CORREGIDA_POR_REMATA', 'un cambio de verdad sí');
select is(pg_temp.vendedor(212, format('fotos = %L', jsonb_build_array(pg_temp.url(1), pg_temp.url(2), pg_temp.url(3)))),
  'CORREGIDA_POR_REMATA', 'no repone la foto');
select is(pg_temp.vendedor(212, format('fotos = %L', jsonb_build_array(pg_temp.url(1), pg_temp.url(31)))),
  'CORREGIDA_POR_REMATA', 'ni suma otra');
select is(pg_temp.vendedor(212, format('fotos = %L', jsonb_build_array(pg_temp.url(2), pg_temp.url(1)))), 'ok', 'reordenar sí');
select is(pg_temp.vendedor(212, format('fotos = %L', jsonb_build_array(pg_temp.url(2)))), 'ok', 'quitar sí');
reset role;
select throws_ok(format('update public.productos set titulo = %L where id = %L', 'Desde el backend', pg_temp.uid(202)),
  '42501', null, 'tampoco desde el backend');
set local role authenticated;
select is(pg_temp.cod(pg_temp.corregir(202, 'Reloj corregido dos veces')), 'ok', 'Remata sí puede volver a corregir');

-- Fotos retiradas: la tarea las copia; las demás no se tocan.
reset role;
select is(pg_temp.retiradas(2), 1::bigint, 'anotada una vez aunque se quitó de varias');
select is((select concat_ws(' ', bucket, ruta = pg_temp.ruta(2), ruta_copia = id || '/' || ruta, borrar_publica)
             from public.tomar_fotos_retiradas() where ruta = pg_temp.ruta(2)), 'fotos-productos t t f',
  'en uso en otra publicación: se copia sin borrar');
update public.productos set fotos = fotos - pg_temp.url(2) where fotos ? pg_temp.url(2);
select is((select borrar_publica from public.tomar_fotos_retiradas() where ruta = pg_temp.ruta(2)), true, 'sin uso: se borra la pública');
select ok(pg_temp.ruta(2) not in (select public.fotos_producto_huerfanas(1000)), 'sin copiar no es huérfana');
select public.confirmar_foto_retirada(id) from public.tomar_fotos_retiradas() where ruta = pg_temp.ruta(2);
select ok(pg_temp.ruta(2) in (select public.fotos_producto_huerfanas(1000)), 'copiada y sin uso, la limpieza la alcanza');

-- Estados.
set local role authenticated;
select pg_temp.como(7802);
select is(pg_temp.cod(public.ocultar_subasta(pg_temp.uid(1204), 'Oculta')), 'ok', 'oculta');
select is(pg_temp.cod(public.cancelar_subasta_admin(pg_temp.uid(1205), 'Fuera')), 'ok', 'cancela');
reset role;
select set_config('cp.aviso', pg_temp.aviso(204, 7811), true);
set local role authenticated;
select is(pg_temp.corregir(204, 'Reloj oculto corregido'), '{"ok":true,"avisados":0}'::jsonb, 'oculta se corrige');
select is(pg_temp.aviso(204, 7811), current_setting('cp.aviso'), 'sin pisar el aviso de ocultada');
select is(pg_temp.cod(pg_temp.corregir(n, 'Título nuevo')), 'ESTADO_INVALIDO', 'no se corrige ' || n)
  from unnest(array[205, 206, 207]) n;
select is(pg_temp.ficha(205)->'puede_corregir', 'false', 'la ficha no lo ofrece');
reset role;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(7816), 'en_revision');
update public.subastas set estado = 'cancelada' where id = pg_temp.uid(1208);
insert into moderacion.pausas(subasta_id, producto_id) values (pg_temp.uid(1208), pg_temp.uid(208))
on conflict (subasta_id) do update set resuelta_en = null;
set local role authenticated;
select is(pg_temp.cod(pg_temp.corregir(208, 'Reloj en pausa')), 'ok', 'en pausa se corrige');

-- Panel: lista, fecha pública, avisos, historial y denuncias.
select pg_temp.como(7802);
select is((select concat_ws(' ', x->>'puede_corregir', x->>'corregida_en' is not null)
             from jsonb_array_elements(public.publicaciones_admin(pg_temp.uid(1201)::text)->'publicaciones') x), 'true t', 'lista');
select is((select concat_ws(' ', x->>'puede_corregir', x->>'corregida_en' is not null)
             from jsonb_array_elements(public.publicaciones_admin(pg_temp.uid(1205)::text)->'publicaciones') x), 'false f', 'lista cancelada');
set local role anon;
select pg_temp.como(null);
select isnt(public.correccion_publica(pg_temp.uid(1201)), null, 'anon ve la fecha');
select is(public.correccion_publica(pg_temp.uid(1210)), null, 'sin corrección');
select is(public.correccion_publica(pg_temp.uid(1204)), null, 'la oculta no se filtra');
set local role authenticated;
select pg_temp.como(7811);
select isnt(public.correccion_publica(pg_temp.uid(1201)), null, 'con sesión también');
select is(public.correccion_publica(pg_temp.uid(1208)), null, 'la frenada no se filtra');

select pg_temp.como(7810);
select set_config('cp.avisos', public.mis_avisos_remata()::text, true);
select is((x - 'id') - 'creado_en', jsonb_build_object('accion', 'publicacion_corregida', 'objetivo_tipo', 'correccion',
    'objetivo_id', pg_temp.uid(1201), 'titulo', 'Reloj de acero', 'detalle', null, 'live_id', null, 'producto_id', pg_temp.uid(201),
    'motivo', 'Sin celulares', 'vigente', true, 'fotos_quitadas', 1,
    'antes', '{"titulo":"Reloj 201 llamame","descripcion":"Descripción larga","categoria":"otros","subcategoria":"otros-otros"}'::jsonb,
    'despues', '{"titulo":"Reloj de acero","descripcion":"Reloj de acero con caja.","categoria":"electronica","subcategoria":"electronica-relojes-inteligentes"}'::jsonb),
  'aviso a quien vende, sin decir quién')
  from jsonb_array_elements(current_setting('cp.avisos')::jsonb->'avisos') x where x->>'objetivo_id' = pg_temp.uid(1201)::text;
select is((select string_agg(x->>'vigente', ',') from jsonb_array_elements(current_setting('cp.avisos')::jsonb->'avisos') x
            where x->>'objetivo_id' = pg_temp.uid(1204)::text), 'true,true', 'corregir no tapa la ocultada');

select pg_temp.como(7802);
select is((select concat_ws(' ', objetivo_tipo, actor_nombre, sobre) from public.historial_admin(p_accion => 'publicacion_corregida')
            where objetivo_id = pg_temp.uid(1201)), 'correccion Persona 7802 Reloj de acero', 'el Moderador lo ve');
select pg_temp.como(7801);
select ok(exists (select 1 from public.historial_admin(p_accion => 'publicacion_corregida')), 'el Dueño lo ve');
select pg_temp.como(7803);
select ok(not exists (select 1 from public.historial_admin(p_accion => 'publicacion_corregida')), 'Pagos y soporte no');
select pg_temp.como(7804);
select ok(not exists (select 1 from public.historial_admin() where objetivo_id = pg_temp.uid(1209) and objetivo_tipo = 'correccion'),
  'a quien le corrigieron no se le dice quién');

-- No cierra denuncias.
select pg_temp.como(7811);
select is(pg_temp.cod(public.denunciar('subasta', pg_temp.uid(1210), 'falso', null)), 'ok', 'denuncia');
select is(pg_temp.cod(pg_temp.corregir(210, 'Reloj denunciado')), 'ok', 'se corrige');
reset role;
select is((select count(*) from moderacion.denuncias where objetivo_id = pg_temp.uid(1210) and resolucion_id is null), 1::bigint,
  'la denuncia sigue pendiente');

select * from finish();
rollback;
