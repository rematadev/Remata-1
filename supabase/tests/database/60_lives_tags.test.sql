-- Tags de lives, buscador y retiro por Remata (odd/tasks/lives-tags.md S1, S3, S4, S6, S7, S8).
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.error(c text, m text) returns jsonb language sql
as $$ select jsonb_build_object('ok', false, 'codigo', c, 'error', m) $$;
create function pg_temp.guardar(l int, t text[]) returns jsonb language sql
as $$ select public.guardar_tags_live(pg_temp.uid(l), t) $$;
create function pg_temp.tags(l int) returns text[] language sql
as $$ select coalesce(array_agg(tag order by orden), '{}') from public.live_tags where live_id = pg_temp.uid(l) $$;
-- Resultado como "live:grupo" en el orden devuelto.
create function pg_temp.buscar(q text) returns text language sql
as $$ select coalesce(string_agg(right(live_id::text, 4) || ':' || grupo, ',' order by n), '')
        from public.buscar_lives(q) with ordinality as r(live_id, grupo, n) $$;

-- 6001..6006 venden, 6007 modera, 6008 administra, 6009 compra.
insert into auth.users(id, phone_confirmed_at)
select pg_temp.uid(n), now() from generate_series(6001,6009) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7600' || n, 'Vendedor ' || n from generate_series(6001,6009) as n;
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(6008));
insert into public.lives(id, vendedor_id, titulo, estado, iniciado_en) values
  (pg_temp.uid(6101), pg_temp.uid(6001), 'Ofertas de la tarde', 'en_vivo', now() - interval '5 hours'),
  (pg_temp.uid(6102), pg_temp.uid(6002), 'Todo para tu bebé', 'en_vivo', now() - interval '1 hour'),
  (pg_temp.uid(6103), pg_temp.uid(6003), 'Liquidación', 'en_vivo', now()),
  (pg_temp.uid(6104), pg_temp.uid(6004), 'Cosas varias', 'en_vivo', now() - interval '2 hours'),
  (pg_temp.uid(6105), pg_temp.uid(6005), 'Bebé preparando', 'preparando', null),
  (pg_temp.uid(6106), pg_temp.uid(6006), 'Bebé terminado', 'finalizado', now());
insert into public.live_moderadores(live_id, usuario_id, puede_chat, puede_productos, puede_vendido)
values (pg_temp.uid(6101), pg_temp.uid(6007), true, true, true);
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
values
  (pg_temp.uid(6201), pg_temp.uid(6003), 'otros', 'otros-otros', 'Cochecito de bebé', 'buen_estado', 'borrador', 100),
  (pg_temp.uid(6202), pg_temp.uid(6004), 'juguetes', 'juguetes-ropa-bebe-ninos', 'Enterito', 'buen_estado', 'borrador', 100),
  (pg_temp.uid(6203), pg_temp.uid(6001), 'otros', 'otros-otros', 'Mecedora', 'buen_estado', 'borrador', 100),
  (pg_temp.uid(6204), pg_temp.uid(6001), 'otros', 'otros-otros', 'Sonajero', 'buen_estado', 'borrador', 100);
insert into public.live_productos(id, live_id, producto_id, precio, orden, estado, quitado_en) values
  (pg_temp.uid(6301), pg_temp.uid(6103), pg_temp.uid(6201), 50, 1, 'disponible', null),
  (pg_temp.uid(6302), pg_temp.uid(6104), pg_temp.uid(6202), 50, 1, 'disponible', null),
  (pg_temp.uid(6303), pg_temp.uid(6101), pg_temp.uid(6203), 50, 1, 'vendido', null),
  (pg_temp.uid(6304), pg_temp.uid(6101), pg_temp.uid(6204), 50, 2, 'disponible', now());

-- palabras_busqueda: los mismos pares que apps/web/lib/lives/tags.test.ts.
select is(public.palabras_busqueda(a), public.palabras_busqueda(b), a || ' = ' || b)
  from (values ('Bebé','bebe'), ('bebés','Bebé'), ('#BEBE','bebé'), ('celulares','Celular'), ('luces','luz'),
               ('nenes','nene'), ('hombres','hombre'), ('relojes','reloj'), ('ropa de bebé','Ropa  bebés')) as v(a, b);
select isnt(public.palabras_busqueda('bebida'), public.palabras_busqueda('bebé'), 'bebida no es bebé');
select isnt(public.palabras_busqueda('mesa'), public.palabras_busqueda('mes'), 'mesa no es mes');
select is(public.palabras_busqueda('Ropa para el bebé'), array['ropa','beb'], 'ignora enlaces y conserva el orden');
select is(public.palabras_busqueda('NIÑOS, Cigüeña; façade'), array['nino','ciguena','facad'], 'quita acentos, ñ y ç');
select is(public.palabras_busqueda(E'bebé ca`sa'), array['beb','casa'], 'texto descompuesto y diacríticos sueltos, como en TS');
select is(public.palabras_busqueda('de la # !'), '{}'::text[], 'sin palabras');

-- Permisos.
select ok(has_function_privilege(r, 'public.palabras_busqueda(text)', 'execute')
      and has_function_privilege(r, 'public.buscar_lives(text)', 'execute'), r || ' busca')
  from unnest(array['anon','authenticated']) as r;
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'), 'solo con sesión: ' || f)
  from unnest(array['public.guardar_tags_live(uuid,text[],bigint)', 'public.listar_tags_admin()', 'public.quitar_tag_live(uuid,text,text)']) as f;
select ok(has_table_privilege(r, 'public.live_tags', 'select')
      and not has_table_privilege(r, 'public.live_tags', 'insert,update,delete,truncate'), r || ' solo lee live_tags')
  from unnest(array['anon','authenticated']) as r;
select ok(not has_table_privilege(r, t, 'select,insert,update,delete'), r || ' no accede a ' || t)
  from unnest(array['anon','authenticated','service_role']) as r,
       unnest(array['moderacion.palabras_tag_bloqueadas','moderacion.live_tags_retirados']) as t;
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.live_tags'::regclass,
  'moderacion.palabras_tag_bloqueadas'::regclass, 'moderacion.live_tags_retirados'::regclass)), 'RLS en las tablas nuevas');

-- Solo el vendedor guarda.
set local role authenticated;
select pg_temp.como(6001);
select is(pg_temp.guardar(6101, array[' #Ropa   de bebé ', 'Juguetes', 'ropa bebés', 'TV']),
  '{"ok":true,"tags":["Ropa de bebé","Juguetes","TV"],"version":1}'::jsonb, 'limpia, junta repetidos y conserva el orden');
select is(pg_temp.tags(6101), array['Ropa de bebé','Juguetes','TV'], 'quedan guardados en orden');
select is((select clave from public.live_tags where live_id = pg_temp.uid(6101) and orden = 1), 'ropa beb', 'clave');
select pg_temp.como(6007);
select is(pg_temp.guardar(6101, array['otro tag'])->>'codigo', 'LIVE_NO_ENCONTRADO', 'el moderador no puede');
select pg_temp.como(6002);
select is(pg_temp.guardar(6101, '{}')->>'codigo', 'LIVE_NO_ENCONTRADO', 'otro vendedor no puede');
select pg_temp.como(null);
select is(pg_temp.guardar(6101, '{}')->>'codigo', 'SIN_SESION', 'sin sesión');
select pg_temp.como(6006);
select is(pg_temp.guardar(6106, array['bebe']), pg_temp.error('ESTADO_LIVE', 'Este live ya finalizó.'), 'live finalizado');
select pg_temp.como(6005);
select is(pg_temp.guardar(6105, array['bebe'])->>'ok', 'true', 'se cargan al preparar');

-- Límites y validaciones; si falla no cambia nada.
select pg_temp.como(6001);
select is(pg_temp.guardar(6101, t), pg_temp.error('TAGS_INVALIDOS', m), m || ' ' || coalesce(t::text, 'null'))
  from (values
    (array['ok', 'a'], 'Escribí al menos 2 letras.'),
    (array['#'], 'Escribí al menos 2 letras.'),
    (array['de la'], 'Escribí al menos 2 letras.'),
    (array['ok', null], 'Escribí al menos 2 letras.'),
    (null::text[], 'Escribí al menos 2 letras.'),
    (array[repeat('x', 31)], 'Cada tag puede tener hasta 30 letras.'),
    (array[repeat('x', 100000)], 'Cada tag puede tener hasta 30 letras.'),
    (array['www.sitio.com'], 'Usá solo letras, números y espacios.'),
    (array['a1','b1','c1','d1','e1','f1'], 'Podés poner hasta 5 tags.'),
    (array_fill('tv'::text, array[21]), 'Podés poner hasta 5 tags.'),
    (array[array['tv','pc']], 'Usá solo letras, números y espacios.')
  ) as v(t, m);
select is(pg_temp.tags(6101), array['Ropa de bebé','Juguetes','TV'], 'los rechazos no cambian nada');
select pg_temp.como(6005);
select is(pg_temp.guardar(6105, array['tv', repeat('x', 30), 'ÑANDÚ 2', 'd1', 'e1', 'Tv'])->>'ok', 'true',
  '2 y 30 letras, mayúsculas con acento y 5 después de juntar');

-- Palabras bloqueadas: por palabra, no por parte.
select pg_temp.como(6001);
select is(pg_temp.guardar(6101, array['nuevo', t]), pg_temp.error('TAG_BLOQUEADO', 'Ese tag no se puede usar.'), 'bloqueado: ' || t)
  from unnest(array['porno','Pornografía','XXX','sexo','escorts','prostitutas','Putas','puto','mierda','cocaína',
                    'marihuana','drogas','éxtasis','metanfetamina','municiones','fusiles','Revólveres','ropa sexo']) as t;
select is(pg_temp.tags(6101), array['Ropa de bebé','Juguetes','TV'], 'el bloqueado no cambia nada');
select pg_temp.como(6005);
select is(pg_temp.guardar(6105, array['pistola de agua','armario','replica','perro','gato'])->>'ok', 'true', 'usos legítimos');
select pg_temp.como(6001);
select is(pg_temp.guardar(6101, array['computadora','sexologia'])->>'ok', 'true', 'una palabra que contiene otra pasa');
select is(pg_temp.guardar(6101, '{}'), '{"ok":true,"tags":[],"version":3}'::jsonb, 'lista vacía válida');
select is(pg_temp.tags(6101), '{}'::text[], 'lista vacía quita todo');
select is(pg_temp.guardar(6101, array['Cuna','Bebé'])->>'ok', 'true', 'vuelve a cargar');

-- Lectura según el live.
set local role anon;
select pg_temp.como(null);
select is(pg_temp.tags(6101), array['Cuna','Bebé'], 'anon lee los de un live al aire');
select is(pg_temp.tags(6105), '{}'::text[], 'anon no lee los de un live preparando');

-- Buscador anónimo: tag, título y producto; dentro del grupo el más reciente.
select is(pg_temp.buscar('bebés'), '6101:1,6102:2,6103:3,6104:3', 'orden por grupo y producto o subcategoría');
select is(pg_temp.buscar('#BEBE'), pg_temp.buscar('bebé'), 'mayúsculas, acentos y # no importan');
select is(pg_temp.buscar('cuna ofertas'), '6101:2', 'tag más título');
select is(pg_temp.buscar('cochecito liquidacion'), '6103:3', 'título más producto');
select is(pg_temp.buscar('cuna avion'), '', 'tienen que aparecer todas');
select is(pg_temp.buscar('niños'), '6104:3', 'por subcategoría');
select is(pg_temp.buscar('mecedora'), '', 'un vendido no cuenta');
select is(pg_temp.buscar('sonajero'), '', 'un quitado no cuenta');
select is(pg_temp.buscar(q), '', 'vacío: ' || coalesce(q, 'null'))
  from unnest(array['', '   ', 'de la', '#', null]) as q;
select is(pg_temp.buscar('cuna' || repeat(' ', 80) || 'avion'), '6101:1', 'solo los primeros 80 caracteres');
select is(pg_temp.buscar('cuna cuna cuna cuna cuna cuna cuna cuna avion'), '6101:1', 'solo las primeras 8 palabras');

reset role;
update public.lives set estado = 'finalizado' where id = pg_temp.uid(6105);
update public.lives set iniciado_en = now() + interval '1 minute' where id = pg_temp.uid(6104);
set local role authenticated;
select pg_temp.como(6009);
select is(pg_temp.buscar('bebe'), '6101:1,6102:2,6104:3,6103:3', 'con sesión: igual, y el más reciente primero');

-- Retiro por Remata.
select pg_temp.como(6001);
select is(public.listar_tags_admin()->>'codigo', 'NO_AUTORIZADO', 'listar solo admin');
select is(public.quitar_tag_live(pg_temp.uid(6101), 'beb')->>'codigo', 'NO_AUTORIZADO', 'quitar solo admin');
select pg_temp.como(6008);
select is(public.listar_tags_admin(), jsonb_build_object('ok', true, 'lives', jsonb_build_array(jsonb_build_object(
  'live_id', pg_temp.uid(6101), 'titulo', 'Ofertas de la tarde', 'vendedor', 'Vendedor 6.',
  'tags', '[{"clave":"cuna","tag":"Cuna"},{"clave":"beb","tag":"Bebé"}]'::jsonb))), 'lives al aire con tags');
select is(public.quitar_tag_live(pg_temp.uid(6999), 'beb')->>'codigo', 'LIVE_NO_ENCONTRADO', 'live inexistente');
select is(public.quitar_tag_live(pg_temp.uid(6101), '  ')->>'codigo', 'TAGS_INVALIDOS', 'clave vacía');
select is(public.quitar_tag_live(pg_temp.uid(6101), 'beb'), '{"ok":true}'::jsonb, 'quita');
select is(public.quitar_tag_live(pg_temp.uid(6101), 'beb'), '{"ok":true}'::jsonb, 'repetir no falla');
select is(pg_temp.tags(6101), array['Cuna'], 'ya no está');
reset role;
select results_eq($$select live_id, clave, tag, admin_id, retirado_en is not null from moderacion.live_tags_retirados$$,
  $$values (pg_temp.uid(6101), 'beb', 'Bebé', pg_temp.uid(6008), true)$$, 'queda quién, qué y cuándo');
set local role authenticated;
select pg_temp.como(6001);
select is(pg_temp.guardar(6101, array['Sillas', t]), pg_temp.error('TAG_RETIRADO', 'Remata quitó ese tag de este live.'), 'no vuelve: ' || t)
  from unnest(array['Bebé','#BEBES','bebe']) as t;
select is(pg_temp.tags(6101), array['Cuna'], 'el retirado no cambia nada');
select is(pg_temp.guardar(6101, array['ropa bebé'])->>'ok', 'true', 'otro tag distinto sí');
select pg_temp.como(6002);
select is(pg_temp.guardar(6102, array['Bebé'])->>'ok', 'true', 'el retiro es solo de ese live');

-- El retiro pide motivo, queda en el historial y quien vende lo ve.
select pg_temp.como(6008);
select is(public.quitar_tag_live(pg_temp.uid(6102), 'beb', m)->>'codigo', 'MOTIVO_INVALIDO', 'motivo inválido: ' || length(m))
  from unnest(array['', '   ', repeat('a', 501)]) m;
select is(public.quitar_tag_live(pg_temp.uid(6102), 'beb', 'No es ropa de bebé'), '{"ok":true}'::jsonb, 'quita con motivo');
select is(public.quitar_tag_live(pg_temp.uid(6102), 'beb', 'Otra'), '{"ok":true}'::jsonb, 'doble toque');
reset role;
select results_eq($$select objetivo_id, motivo from moderacion.eventos where accion = 'tag_quitado' order by id$$,
  $$values (pg_temp.uid(6101), 'Tag no permitido en Remata.'), (pg_temp.uid(6102), 'No es ropa de bebé')$$,
  'un evento por retiro; sin motivo, el de siempre');
set local role authenticated;
select pg_temp.como(6002);
select is((select jsonb_agg(jsonb_build_array(a->>'accion', a->>'detalle', a->>'motivo', a->>'live_id'))
    from jsonb_array_elements(public.mis_avisos_remata()->'avisos') a),
  jsonb_build_array(jsonb_build_array('tag_quitado', 'Bebé', 'No es ropa de bebé', pg_temp.uid(6102))), 'quien vende ve qué tag y por qué');

-- Más de 20 lives (S8) y tope de 50.
reset role;
insert into auth.users(id) select pg_temp.uid(n) from generate_series(6401,6455) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7600' || n, 'Vendedor ' || n from generate_series(6401,6455) as n;
insert into public.lives(id, vendedor_id, titulo, estado, iniciado_en)
select pg_temp.uid(n + 100), pg_temp.uid(n), 'Zapatos ' || n, 'en_vivo', now() - make_interval(mins => n - 6400)
  from generate_series(6401,6425) as n;
set local role anon;
select pg_temp.como(null);
select is((select count(*)::int from public.buscar_lives('zapato')), 25, 'no se limita a 20');
reset role;
insert into public.lives(id, vendedor_id, titulo, estado, iniciado_en)
select pg_temp.uid(n + 100), pg_temp.uid(n), 'Zapatos ' || n, 'en_vivo', now() - make_interval(mins => n - 6400)
  from generate_series(6426,6455) as n;
set local role anon;
select is((select count(*)::int from public.buscar_lives('zapato')), 50, 'hasta 50');

-- Vendedor suspendido: su live no aparece.
reset role;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(6002), 'en_revision'), (pg_temp.uid(6003), 'baneada');
set local role anon;
select is(pg_temp.buscar('bebe'), '6101:1,6104:3', 'los suspendidos no aparecen');
set local role authenticated;
select pg_temp.como(6002);
select is(pg_temp.guardar(6102, '{}')->>'codigo', 'CUENTA_RESTRINGIDA', 'suspendido no guarda');

select * from finish();
rollback;
