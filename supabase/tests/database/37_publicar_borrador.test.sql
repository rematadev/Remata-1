-- publicar_borrador: un borrador propio pasa a subasta activa, todo o nada.
begin;
select plan(54);

-- 3701 vende (con tienda), 3702 otro vendedor, 3703 restringido, 3704 compra.
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, now() from generate_series(3701,3704) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7200' || n, 'Usuario ' || n
  from generate_series(3701,3704) as n;

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.foto(dueno int) returns text language sql
as $$ select 'https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/' || pg_temp.uid(dueno)
  || '/bbbbbbbb-0000-0000-0000-000000000001.jpg' $$;
insert into storage.objects(bucket_id, name)
select 'fotos-productos', pg_temp.uid(n) || '/bbbbbbbb-0000-0000-0000-000000000001.jpg' from generate_series(3701,3702) as n;
create function pg_temp.borrador(n int, dueno int default 3701, estado text default 'borrador') returns void language sql
as $$
  insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base, fotos)
  values (pg_temp.uid(n), pg_temp.uid(dueno), 'otros', 'otros-otros', 'Florero rápido', 'aceptable',
    estado::public.estado_producto, 50, jsonb_build_array(pg_temp.foto(dueno)))
$$;
select pg_temp.borrador(n) from generate_series(3710,3717) as n;
select pg_temp.borrador(n) from generate_series(3720,3729) as n;
select pg_temp.borrador(3730, 3702);
select pg_temp.borrador(3731, 3703);
select pg_temp.borrador(3732, estado => 'vendido');
select pg_temp.borrador(3733, estado => 'archivado');
select pg_temp.borrador(3734, estado => 'vendido_externamente');
insert into public.tiendas(id, usuario_id, slug)
values (pg_temp.uid(3709), pg_temp.uid(3701), 'tienda-3701');

-- 3740 en preparación, 3741 al aire (3702 no puede: un live abierto por vendedor), 3742 terminado.
insert into public.lives(id, vendedor_id, titulo, estado) values
  (pg_temp.uid(3740), pg_temp.uid(3701), 'Live abierto', 'preparando'),
  (pg_temp.uid(3742), pg_temp.uid(3701), 'Live terminado', 'finalizado');
insert into public.live_productos(id, live_id, producto_id, precio, orden) values
  (pg_temp.uid(3750), pg_temp.uid(3740), pg_temp.uid(3720), 50, 1),
  (pg_temp.uid(3751), pg_temp.uid(3742), pg_temp.uid(3721), 50, 1),
  (pg_temp.uid(3752), pg_temp.uid(3742), pg_temp.uid(3722), 50, 2);

-- 3722: reserva todavía abierta de un live terminado. 3723 y 3724: ya tuvieron subasta.
insert into public.live_reservas(live_id, live_producto_id, producto_id, vendedor_id, comprador_id, precio, moneda,
  vence_en, producto_estado_previo)
values (pg_temp.uid(3742), pg_temp.uid(3752), pg_temp.uid(3722), pg_temp.uid(3701), pg_temp.uid(3704), 50, 'BOB',
  now() + interval '10 minutes', 'borrador');
update public.productos set estado = 'reservado' where id = pg_temp.uid(3722);
insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en)
values (pg_temp.uid(3723), pg_temp.uid(3701), 'activa', 50, 10, now(), now() + interval '1 day'),
       (pg_temp.uid(3724), pg_temp.uid(3701), 'finalizada', 50, 10, now() - interval '2 days', now() - interval '1 day');

create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)), true) $$;
create function pg_temp.publicar(
  id int, titulo text default 'Florero de cerámica', descripcion text default 'Sin golpes ni rajaduras.',
  categoria text default 'hogar', subcategoria text default 'hogar-decoracion-iluminacion',
  condicion text default 'buen_estado', precio numeric default 80, incremento numeric default 20,
  duracion text default '1d'
) returns jsonb language sql
as $$ select public.publicar_borrador(pg_temp.uid(id), titulo, descripcion, categoria, subcategoria,
  condicion, precio, incremento, duracion) $$;
-- Huella de todo lo que un rechazo no puede tocar.
create function pg_temp.huella() returns text language sql security definer
as $$
  select md5(coalesce((select string_agg(p::text, '|' order by id) from public.productos p), '')
    || coalesce((select string_agg(s::text, '|' order by id) from public.subastas s), ''))
$$;
create temp table antes as select pg_temp.huella() as h;
grant select on antes to authenticated;

select ok(has_function_privilege('authenticated',
  'public.publicar_borrador(uuid,text,text,text,text,text,numeric,numeric,text,text[])', 'execute'), 'authenticated ejecuta');
select ok(not has_function_privilege('anon',
  'public.publicar_borrador(uuid,text,text,text,text,text,numeric,numeric,text,text[])', 'execute'), 'anon no ejecuta');
select is(
  (select prosecdef::text || ' ' || array_to_string(proconfig, ',') from pg_proc where oid =
    'public.publicar_borrador(uuid,text,text,text,text,text,numeric,numeric,text,text[])'::regprocedure),
  'true search_path=""', 'security definer con search_path vacío');

set local role authenticated;
select pg_temp.como(3701);

-- Datos inválidos.
select is(pg_temp.publicar(3710, titulo => '  Taza  ')->>'codigo', 'TITULO_INVALIDO', 'título corto');
select is(pg_temp.publicar(3710, titulo => repeat('a', 121))->>'codigo', 'TITULO_INVALIDO', 'título largo');
select is(pg_temp.publicar(3710, titulo => null)->>'codigo', 'TITULO_INVALIDO', 'sin título');
select is(pg_temp.publicar(3710, descripcion => '  muy mal  ')->>'codigo', 'DESCRIPCION_INVALIDA', 'descripción corta');
select is(pg_temp.publicar(3710, descripcion => repeat('a', 2001))->>'codigo', 'DESCRIPCION_INVALIDA', 'descripción larga');
select is(pg_temp.publicar(3710, descripcion => null)->>'codigo', 'DESCRIPCION_INVALIDA', 'sin descripción');
select is(pg_temp.publicar(3710, categoria => 'electronica')->>'codigo', 'CATEGORIA_INVALIDA', 'subcategoría de otra categoría');
select is(pg_temp.publicar(3710, categoria => null)->>'codigo', 'CATEGORIA_INVALIDA', 'sin categoría');
select is(pg_temp.publicar(3710, subcategoria => null)->>'codigo', 'CATEGORIA_INVALIDA', 'sin subcategoría');
select is(pg_temp.publicar(3710, condicion => 'roto')->>'codigo', 'CONDICION_INVALIDA', 'condición inexistente');
select is(pg_temp.publicar(3710, condicion => null)->>'codigo', 'CONDICION_INVALIDA', 'sin condición');
select is(pg_temp.publicar(3710, precio => 0.99)->>'codigo', 'PRECIO_INVALIDO', 'precio menor que 1');
select is(pg_temp.publicar(3710, precio => 999999.01)->>'codigo', 'PRECIO_INVALIDO', 'precio sobre el tope');
select is(pg_temp.publicar(3710, precio => 'NaN')->>'codigo', 'PRECIO_INVALIDO', 'precio NaN');
select is(pg_temp.publicar(3710, precio => null)->>'codigo', 'PRECIO_INVALIDO', 'sin precio');
select is(pg_temp.publicar(3710, incremento => 9)->>'codigo', 'INCREMENTO_INVALIDO', 'incremento menor que 10');
select is(pg_temp.publicar(3710, incremento => 15)->>'codigo', 'INCREMENTO_INVALIDO', 'incremento no múltiplo de 10');
select is(pg_temp.publicar(3710, incremento => 10010)->>'codigo', 'INCREMENTO_INVALIDO', 'incremento sobre el tope');
select is(pg_temp.publicar(3710, incremento => 'NaN')->>'codigo', 'INCREMENTO_INVALIDO', 'incremento NaN');
select is(pg_temp.publicar(3710, incremento => null)->>'codigo', 'INCREMENTO_INVALIDO', 'sin incremento');
select is(pg_temp.publicar(3710, duracion => '2d')->>'codigo', 'DURACION_INVALIDA', 'duración fuera de la lista');
select is(pg_temp.publicar(3710, duracion => null)->>'codigo', 'DURACION_INVALIDA', 'sin duración');

-- Productos que no se pueden publicar.
select is(pg_temp.publicar(3730),
  '{"ok":false,"codigo":"PRODUCTO_NO_ENCONTRADO","error":"Producto no encontrado."}'::jsonb, 'producto de otro');
select is(pg_temp.publicar(3799)->>'codigo', 'PRODUCTO_NO_ENCONTRADO', 'producto inexistente');
select is(pg_temp.publicar(3720)->>'codigo', 'PRODUCTO_EN_LIVE', 'en un live en preparación');
select is(pg_temp.publicar(3722)->>'codigo', 'PRODUCTO_RESERVADO', 'con reserva abierta');
select is(pg_temp.publicar(3723)->>'codigo', 'YA_TUVO_SUBASTA', 'con subasta activa');
select is(pg_temp.publicar(3724)->>'codigo', 'YA_TUVO_SUBASTA', 'con subasta terminada');
select is(pg_temp.publicar(3732)->>'codigo', 'PRODUCTO_VENDIDO', 'vendido');
select is(pg_temp.publicar(3734)->>'codigo', 'PRODUCTO_VENDIDO', 'vendido por fuera');
select is(pg_temp.publicar(3733)->>'codigo', 'PRODUCTO_NO_DISPONIBLE', 'archivado');
reset role;
update public.lives set estado = 'en_vivo' where id = pg_temp.uid(3740);
set local role authenticated;
select pg_temp.como(3701);
select is(pg_temp.publicar(3720)->>'codigo', 'PRODUCTO_EN_LIVE', 'en un live al aire');
select is(pg_temp.huella(), (select h from antes), 'ningún rechazo cambia productos ni subastas');

-- Alta correcta: fechas del reloj de la base, fotos intactas.
select is(pg_temp.publicar(3710, titulo => '  Florero de cerámica  ', descripcion => '  Sin golpes ni rajaduras.  ',
  precio => 80.005) - 'subasta_id', '{"ok":true}'::jsonb, 'publica un borrador');
reset role;
select results_eq(
  $$select titulo, descripcion, categoria_id, subcategoria_id, condicion::text, estado::text, precio_base, tienda_id, fotos
      from public.productos where id = pg_temp.uid(3710)$$,
  $$values ('Florero de cerámica'::text, 'Sin golpes ni rajaduras.'::text, 'hogar'::text,
    'hogar-decoracion-iluminacion'::text, 'buen_estado'::text, 'en_subasta'::text, 80.01::numeric, pg_temp.uid(3709),
    jsonb_build_array(pg_temp.foto(3701)))$$, 'producto actualizado con su foto');
select results_eq(
  $$select vendedor_id, estado::text, precio_actual, incremento_minimo, total_pujas, ganador_id,
      finaliza_en - inicia_en, inicia_en between now() and clock_timestamp()
      from public.subastas where producto_id = pg_temp.uid(3710)$$,
  $$values (pg_temp.uid(3701), 'activa'::text, 80.01::numeric, 20::numeric, 0, null::uuid, interval '24 hours', true)$$,
  'subasta activa desde el reloj de la base');
set local role authenticated;
select pg_temp.como(3701);
select is(pg_temp.publicar(3710)->>'codigo', 'YA_TUVO_SUBASTA', 'repetir no crea otra');
select is((select count(*)::int from public.subastas where producto_id = pg_temp.uid(3710)), 1, 'una sola subasta');

-- Cada duración del formulario.
select is(
  (select string_agg(pg_temp.publicar(n, duracion => d)->>'ok', ',' order by n)
     from (values (3711,'1h'),(3712,'3h'),(3713,'6h'),(3714,'12h'),(3715,'3d'),(3716,'7d')) as v(n,d)),
  'true,true,true,true,true,true', 'acepta las demás duraciones');
select is(
  (select string_agg((finaliza_en - inicia_en)::text, ',' order by producto_id) from public.subastas
    where producto_id between pg_temp.uid(3711) and pg_temp.uid(3716)),
  '01:00:00,03:00:00,06:00:00,12:00:00,3 days,7 days', 'duración exacta de cada una');
select is(pg_temp.publicar(3717, titulo => repeat('a', 120), descripcion => repeat('b', 2000), precio => 999999,
  incremento => 10000)->>'ok', 'true', 'los topes son válidos');

-- Sin vender en un live terminado: sigue en el catálogo, entra en el próximo live y se puede subastar.
reset role;
update public.lives set estado = 'finalizado' where id = pg_temp.uid(3740);
set local role authenticated;
select pg_temp.como(3701);
create temp table proximo as select public.crear_live('El próximo') as r;
select is((select r->>'ok' from proximo), 'true', 'abre el próximo live');
-- La misma consulta que el catálogo del estudio.
select ok(exists(select 1 from public.productos where id = pg_temp.uid(3721) and vendedor_id = pg_temp.uid(3701)
  and estado in ('borrador', 'activo_precio_fijo', 'en_subasta')), 'el catálogo del estudio lo lista');
select is(public.agregar_producto_live((select (r->>'live_id')::uuid from proximo), pg_temp.uid(3721), 60)->>'ok',
  'true', 'se agrega al próximo live');
select is(pg_temp.publicar(3721)->>'codigo', 'PRODUCTO_EN_LIVE', 'mientras está en el próximo no se subasta');
select is(public.finalizar_live((select (r->>'live_id')::uuid from proximo))->>'ok', 'true', 'termina sin venderse');
select is(pg_temp.publicar(3721)->>'ok', 'true', 'tras el live se puede subastar');

-- Sesión y moderación.
reset role;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(3703), 'baneada');
set local role authenticated;
select pg_temp.como(3703);
select is(pg_temp.publicar(3731)->>'codigo', 'CUENTA_RESTRINGIDA', 'restringido');
set local request.jwt.claims = '{}';
select is(pg_temp.publicar(3725)->>'codigo', 'SIN_SESION', 'sin sesión');
set local role anon;
select throws_ok($$select pg_temp.publicar(3725)$$, '42501', null, 'anon no ejecuta');
reset role;
select is((select string_agg(estado::text, ',' order by id) from public.productos
  where id in (pg_temp.uid(3725), pg_temp.uid(3731))), 'borrador,borrador', 'siguen en borrador');

select * from finish();
rollback;
