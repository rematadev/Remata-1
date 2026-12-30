-- Fotos obligatorias al publicar: publicar_subasta, publicar_borrador y el alta directa.
begin;
select plan(41);

-- 6501 vende (con tienda), 6502 otro vendedor, 6503 moderó un live de 6501.
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, now() from generate_series(6501,6503) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7500' || n, 'Usuario ' || n
  from generate_series(6501,6503) as n;

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.ruta(dueno int, i int) returns text language sql
as $$ select pg_temp.uid(dueno)::text || '/bbbbbbbb-0000-0000-0000-' || lpad(i::text, 12, '0') || '.jpg' $$;
create function pg_temp.url(dueno int, i int) returns text language sql
as $$ select 'https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/' || pg_temp.ruta(dueno, i) $$;
insert into public.tiendas(id, usuario_id, slug) values (pg_temp.uid(6509), pg_temp.uid(6501), 'tienda-6501');
insert into storage.objects(bucket_id, name, created_at)
select 'fotos-productos', pg_temp.ruta(d, i), now() - age
  from (values (6501, 1, interval '1 minute'), (6501, 2, interval '1 minute'), (6501, 3, interval '1 minute'),
    (6501, 4, interval '1 minute'), (6501, 5, interval '1 minute'), (6501, 6, interval '1 minute'),
    (6501, 7, interval '1 minute'), (6501, 8, interval '13 hours'), (6502, 9, interval '1 minute'),
    (6503, 10, interval '1 minute')) as f(d, i, age);

insert into public.lives(id, vendedor_id, titulo, estado) values
  (pg_temp.uid(6540), pg_temp.uid(6501), 'Live terminado', 'finalizado');
insert into public.live_moderadores(live_id, usuario_id, puede_chat, puede_productos, puede_vendido, quitado_en)
values (pg_temp.uid(6540), pg_temp.uid(6503), false, true, false, now());

-- 6520 con foto de la carga de quien moderó, 6521 sin fotos, 6522 con dirección externa,
-- 6523 con foto ajena, 6524 con foto propia vieja, 6525 sin fotos (alta directa).
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base, fotos)
select pg_temp.uid(n), pg_temp.uid(6501), 'otros', 'otros-otros', 'Florero rápido', 'aceptable', 'borrador', 50, fotos
  from (values (6520, jsonb_build_array(pg_temp.url(6503, 10))), (6521, '[]'::jsonb),
    (6522, '["https://ajena.invalid/a.jpg"]'::jsonb), (6523, jsonb_build_array(pg_temp.url(6502, 9))),
    (6524, jsonb_build_array(pg_temp.url(6501, 8))), (6525, '[]'::jsonb)) as p(n, fotos);

create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims',
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)), true) $$;
create function pg_temp.nueva(id int, fotos text[], titulo text default 'Florero de cerámica') returns jsonb language sql
as $$ select public.publicar_subasta(pg_temp.uid(id), titulo, 'Sin golpes ni rajaduras.', 'hogar',
  'hogar-decoracion-iluminacion', 'buen_estado', 80, 20, '1d', fotos) $$;
-- Sin p_fotos: la llamada que hace la web anterior.
create function pg_temp.anterior(id int) returns jsonb language sql
as $$ select public.publicar_borrador(pg_temp.uid(id), 'Florero de cerámica', 'Sin golpes ni rajaduras.', 'hogar',
  'hogar-decoracion-iluminacion', 'buen_estado', 80, 20, '1d') $$;
create function pg_temp.borrador(id int, fotos text[]) returns jsonb language sql
as $$ select public.publicar_borrador(pg_temp.uid(id), 'Florero de cerámica', 'Sin golpes ni rajaduras.', 'hogar',
  'hogar-decoracion-iluminacion', 'buen_estado', 80, 20, '1d', fotos) $$;
create function pg_temp.total() returns bigint language sql security definer
as $$ select (select count(*) from public.productos) * 1000 + (select count(*) from public.subastas) $$;
create temp table antes as select pg_temp.total() as n;
grant select on antes to authenticated;

select is((select count(*)::int from pg_proc where proname = 'publicar_borrador' and pronamespace = 'public'::regnamespace),
  1, 'una sola firma de publicar_borrador');
select ok(has_function_privilege('authenticated',
  'public.publicar_subasta(uuid,text,text,text,text,text,numeric,numeric,text,text[])', 'execute'), 'authenticated ejecuta');
select ok(not has_function_privilege('anon',
  'public.publicar_subasta(uuid,text,text,text,text,text,numeric,numeric,text,text[])', 'execute'), 'anon no ejecuta');
select ok(not has_function_privilege('authenticated', 'moderacion.fotos_publicacion(text[],uuid,jsonb)', 'execute'),
  'la función interna no es de clientes');

set local role authenticated;
select pg_temp.como(6501);

-- Rechazos: ni producto ni subasta.
select is(pg_temp.nueva(6530, null),
  '{"ok":false,"codigo":"FOTO_REQUERIDA","error":"Agregá al menos una foto."}'::jsonb, 'sin fotos');
select is(pg_temp.nueva(6530, '{}')->>'codigo', 'FOTO_REQUERIDA', 'lista vacía');
select is(pg_temp.nueva(6530, array[pg_temp.ruta(6502, 9)])->>'codigo', 'FOTO_INVALIDA', 'ruta de otra persona');
select is(pg_temp.nueva(6530, array[pg_temp.url(6501, 1)])->>'codigo', 'FOTO_INVALIDA', 'una URL que el producto no tiene');
select is(pg_temp.nueva(6530, array['https://ajena.invalid/a.jpg'])->>'codigo', 'FOTO_INVALIDA', 'URL externa');
select is(pg_temp.nueva(6530, array[pg_temp.ruta(6501, 99)])->>'codigo', 'FOTO_INVALIDA', 'ruta inexistente');
select is(pg_temp.nueva(6530, array[pg_temp.ruta(6501, 8)])->>'codigo', 'FOTO_INVALIDA', 'subida hace más de 12 h');
select is(pg_temp.nueva(6530, array[pg_temp.ruta(6501, 1), null])->>'codigo', 'FOTO_INVALIDA', 'un elemento nulo');
select is(pg_temp.nueva(6530, array(select pg_temp.ruta(6501, i) from generate_series(1,7) i))->>'codigo',
  'DEMASIADAS_FOTOS', 'más de 6');
select is(pg_temp.nueva(6530, array[pg_temp.ruta(6501, 1), pg_temp.ruta(6501, 1)])->>'codigo',
  'FOTO_REPETIDA', 'repetidas');
select is(pg_temp.nueva(6530, array[pg_temp.ruta(6501, 1)], 'Taza')->>'codigo', 'TITULO_INVALIDO', 'datos inválidos');
select is(pg_temp.total(), (select n from antes), 'ningún rechazo deja un producto suelto');

-- Alta correcta: orden pedido, la primera es la portada.
create temp table alta as select pg_temp.nueva(6530, array[pg_temp.ruta(6501, 2), pg_temp.ruta(6501, 1)]) as r;
select is((select r->>'ok' from alta), 'true', 'publica un producto nuevo');
select is((select fotos from public.productos where id = pg_temp.uid(6530)),
  jsonb_build_array(pg_temp.url(6501, 2), pg_temp.url(6501, 1)), 'guarda las fotos en el orden dado');
select results_eq(
  $$select p.estado::text, p.tienda_id, p.titulo, p.precio_base, s.precio_actual, s.estado::text
      from public.productos p join public.subastas s on s.producto_id = p.id where p.id = pg_temp.uid(6530)$$,
  $$values ('en_subasta'::text, pg_temp.uid(6509), 'Florero de cerámica'::text, 80::numeric, 80::numeric, 'activa'::text)$$,
  'producto y subasta juntos, en la tienda propia');
select is(pg_temp.nueva(6530, array[pg_temp.ruta(6501, 2), pg_temp.ruta(6501, 1)]), (select r from alta),
  'repetir devuelve la misma subasta');
select is(pg_temp.total(), (select n + 1001 from antes), 'sin duplicados');
select pg_temp.como(6502);
select is(pg_temp.nueva(6530, array[pg_temp.ruta(6502, 9)]),
  '{"ok":false,"codigo":"SOLICITUD_REUSADA","error":"No pudimos repetir la publicación. Recargá la página."}'::jsonb,
  'el id de otra persona se rechaza sin revelar nada');
select pg_temp.como(6501);
select is(pg_temp.nueva(6521, array[pg_temp.ruta(6501, 1)])->>'codigo', 'SOLICITUD_REUSADA',
  'un producto propio sin subasta no se reutiliza');

-- Borradores.
select is(pg_temp.anterior(6521)->>'codigo', 'FOTO_REQUERIDA', 'sin parámetro y sin fotos');
select is(pg_temp.anterior(6522)->>'codigo', 'FOTO_REQUERIDA', 'sin parámetro, solo una dirección externa');
select is(pg_temp.anterior(6523)->>'codigo', 'FOTO_REQUERIDA', 'sin parámetro, solo una foto ajena');
select is(pg_temp.anterior(6520)->>'ok', 'true', 'sin parámetro conserva la foto subida al moderar');
select is((select fotos from public.productos where id = pg_temp.uid(6520)),
  jsonb_build_array(pg_temp.url(6503, 10)), 'la foto queda igual');
select is(pg_temp.borrador(6524, array[pg_temp.ruta(6501, 3), pg_temp.url(6501, 8)])->>'ok', 'true',
  'suma una nueva a una que ya tenía, aunque sea vieja');
select is((select fotos from public.productos where id = pg_temp.uid(6524)),
  jsonb_build_array(pg_temp.url(6501, 3), pg_temp.url(6501, 8)), 'la nueva queda de portada');

-- Alta directa por fuera de la web.
select throws_ok($$insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en)
  values (pg_temp.uid(6525), pg_temp.uid(6501), 'activa', 50, 10, now(), now() + interval '1 day')$$,
  '42501', 'Agregá al menos una foto.', 'alta directa sin foto');
select throws_ok($$insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en)
  values (pg_temp.uid(6522), pg_temp.uid(6501), 'activa', 50, 10, now(), now() + interval '1 day')$$,
  '42501', 'Agregá al menos una foto.', 'alta directa con dirección externa');
select throws_ok($$insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en)
  values (pg_temp.uid(6523), pg_temp.uid(6501), 'activa', 50, 10, now(), now() + interval '1 day')$$,
  '42501', 'Agregá al menos una foto.', 'alta directa con foto ajena');
update public.productos set fotos = jsonb_build_array(pg_temp.url(6501, 4)) where id = pg_temp.uid(6525);
select lives_ok($$insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en)
  values (pg_temp.uid(6525), pg_temp.uid(6501), 'activa', 50, 10, now(), now() + interval '1 day')$$,
  'alta directa con foto propia');

-- Una propia no habilita direcciones de otro lado, y lo publicado no se puede vaciar ni reemplazar.
reset role;
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base, fotos)
values (pg_temp.uid(6526), pg_temp.uid(6501), 'otros', 'otros-otros', 'Florero mezclado', 'aceptable', 'borrador', 50,
  jsonb_build_array(pg_temp.url(6501, 5), 'https://ajena.invalid/a.jpg'));
set local role authenticated;
select is(pg_temp.anterior(6526)->>'codigo', 'FOTO_INVALIDA', 'una propia y una externa, al publicar');
select throws_ok($$insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en)
  values (pg_temp.uid(6526), pg_temp.uid(6501), 'activa', 50, 10, now(), now() + interval '1 day')$$,
  '42501', 'Agregá al menos una foto.', 'una propia y una externa, alta directa');
select throws_ok($$update public.productos set fotos = '[]' where id = pg_temp.uid(6530)$$,
  '42501', 'La subasta necesita entre 1 y 6 fotos propias.', 'no se vacían las fotos de una subasta');
select throws_ok($$update public.productos set fotos = fotos || '["https://ajena.invalid/a.jpg"]' where id = pg_temp.uid(6530)$$,
  '42501', 'La subasta necesita entre 1 y 6 fotos propias.', 'no se suma una externa a una subasta');
select lives_ok($$update public.productos set fotos = jsonb_build_array(pg_temp.url(6501, 6)) where id = pg_temp.uid(6530)$$,
  'una propia sí se puede cambiar');
select lives_ok($$update public.productos set fotos = '[]' where id = pg_temp.uid(6526)$$, 'un borrador sí se puede vaciar');

set local role anon;
select throws_ok($$select pg_temp.nueva(6531, null)$$, '42501', null, 'anon no publica');

reset role;
select * from finish();
rollback;
