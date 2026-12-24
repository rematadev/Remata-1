-- productos.fotos acotada para clientes, fotos en uso, y limpieza diaria.
begin;
select plan(26);

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.foto(i int) returns text language sql
as $$ select 'cccccccc-0000-0000-0000-' || lpad(i::text, 12, '0') $$;
create function pg_temp.ruta(i int) returns text language sql
as $$ select pg_temp.uid(3601)::text || '/' || pg_temp.foto(i) || '.jpg' $$;
create function pg_temp.url(i int) returns text language sql
as $$ select 'https://x.supabase.co/storage/v1/object/public/fotos-productos/' || pg_temp.ruta(i) $$;
create function pg_temp.muchas(n int) returns jsonb language sql
as $$ select jsonb_agg('u' || i) from generate_series(1, n) as i $$;

insert into auth.users(id, phone_confirmed_at) values (pg_temp.uid(3601), now());
insert into public.usuarios(id, telefono, nombre_completo) values (pg_temp.uid(3601), '71003601', 'Usuario 3601');
create function pg_temp.crear(id int, fotos jsonb) returns void language sql
as $$ insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, precio_base, fotos)
  values (pg_temp.uid(id), pg_temp.uid(3601), 'otros', 'otros-otros', 'Producto ' || id, 'buen_estado', 10, fotos) $$;
create function pg_temp.poner(id int, valor jsonb) returns void language sql
as $$ update public.productos set fotos = valor where productos.id = pg_temp.uid($1) $$;

-- Fotos viejas (2, 3...) y una reciente (1).
insert into storage.objects(bucket_id, name, created_at)
select 'fotos-productos', pg_temp.ruta(i), now() - case when i = 1 then interval '1 minute' else interval '25 hours' end
  from generate_series(1, 8) as i;

-- Fila anterior a la regla, escrita sin pasar por un cliente.
select pg_temp.crear(3650, pg_temp.muchas(50) || '[{"a":1}, 7]'::jsonb);
select pg_temp.crear(3651, '[]');

set local role authenticated;
select set_config('request.jwt.claims', format('{"sub":"%s"}', pg_temp.uid(3601)), true);
select lives_ok($$select pg_temp.crear(3652, pg_temp.muchas(10))$$, 'hasta 10 fotos');
select throws_ok($$select pg_temp.crear(3653, pg_temp.muchas(11))$$, '23514', null, '11 no (alta)');
select throws_ok($$select pg_temp.poner(3651, pg_temp.muchas(11))$$, '23514', null, '11 no (cambio)');
select throws_ok($$select pg_temp.poner(3651, pg_temp.muchas(200000))$$, '23514', null, '200.000 no');
select throws_ok($$select pg_temp.poner(3651, '[1]')$$, '23514', null, 'solo textos');
select throws_ok($$select pg_temp.poner(3651, '[["a"]]')$$, '23514', null, 'sin anidar');
select throws_ok($$select pg_temp.poner(3651, '{"a":"b"}')$$, '23514', null, 'tiene que ser un array');
select throws_ok($$select pg_temp.poner(3651, jsonb_build_array(repeat('a', 9000)))$$, '23514', null, 'tamaño total acotado');
select lives_ok($$update public.productos set titulo = 'Otro nombre' where id = pg_temp.uid(3650)$$, 'la fila vieja se puede editar');
select lives_ok($$update public.productos set titulo = 'Otro más', fotos = fotos where id = pg_temp.uid(3650)$$, 'reenviar las mismas fotos');

-- Un cliente no puede volver a referenciar una foto que la limpieza puede estar borrando.
select lives_ok($$select pg_temp.poner(3651, jsonb_build_array(pg_temp.url(1)))$$, 'foto reciente');
select throws_ok($$select pg_temp.poner(3651, jsonb_build_array(pg_temp.url(2)))$$, '23514', 'Volvé a subir la foto.', 'foto vieja sin usar, no');
select throws_ok($$select pg_temp.poner(3651, jsonb_build_array(upper(pg_temp.foto(2)) || '.jpg'))$$, '23514', null, 'ni en mayúsculas');
select throws_ok($$select pg_temp.crear(3654, jsonb_build_array(replace(pg_temp.url(2), pg_temp.uid(3601)::text || '/', 'x%2F')))$$,
  '23514', null, 'ni codificada (alta)');
select lives_ok($$select pg_temp.poner(3651, '["https://otro.example/a.jpg"]')$$, 'otras URL se permiten');

-- El sistema no queda bloqueado por la fila vieja.
reset role;
select lives_ok($$update public.productos set estado = 'reservado' where id = pg_temp.uid(3650)$$, 'cambio de estado del sistema');
select lives_ok($$select pg_temp.crear(3655, (select fotos from public.productos where id = pg_temp.uid(3650)))$$,
  'la moderación puede copiar el producto');
set local role service_role;
select lives_ok($$select pg_temp.poner(3655, jsonb_build_array(pg_temp.url(3)))$$, 'service_role no tiene la restricción');
reset role;

-- En uso: basta con que el UUID de la foto aparezca.
delete from public.productos where id in (pg_temp.uid(3650), pg_temp.uid(3655));
select pg_temp.poner(3651, jsonb_build_array(pg_temp.url(2) || '?v=2'));
select pg_temp.crear(3656, jsonb_build_array(replace(pg_temp.url(3), '/' || pg_temp.foto(3), '%2F' || pg_temp.foto(3))));
select pg_temp.crear(3657, jsonb_build_array(jsonb_build_object('url', pg_temp.url(4))));
select pg_temp.crear(3658, jsonb_build_array(jsonb_build_array(upper(pg_temp.url(5)))));
select pg_temp.crear(3659, jsonb_build_array(pg_temp.foto(6) || '.webp', pg_temp.url(7) || '#x'));
set local role service_role;
select results_eq($$select * from public.fotos_producto_huerfanas(100) as h(n) where n like '%/cccccccc-%'$$,
  $$values (pg_temp.ruta(8))$$, 'solo la que no aparece en ningún lado');
reset role;

-- Limpieza diaria: mismo endpoint y secretos que el corte de video.
delete from vault.secrets where name in ('lives_limpieza_url','lives_limpieza_secret');
delete from net.http_request_queue;
select is((select count(*)::int from cron.job where jobname = 'limpiar-fotos-lives' and schedule ~ '^\d+ \d+ \* \* \*$'), 1, 'cron diario');
select lives_ok($$select moderacion.limpiar_fotos_lives()$$, 'sin secretos no falla');
select is((select count(*)::int from net.http_request_queue), 0, 'sin secretos no pide nada');
select vault.create_secret('http://web.invalid/api/lives/limpieza','lives_limpieza_url');
select lives_ok($$select moderacion.limpiar_fotos_lives()$$, 'con un solo secreto tampoco');
select is((select count(*)::int from net.http_request_queue), 0, 'no pide nada');
select vault.create_secret('secreto-de-prueba-de-32-caracteres!!','lives_limpieza_secret');
select moderacion.limpiar_fotos_lives();
select results_eq(
  $$select method::text, url, headers->>'Authorization', convert_from(body, 'UTF8')::jsonb from net.http_request_queue$$,
  $$values ('POST'::text, 'http://web.invalid/api/lives/limpieza'::text,
            'Bearer secreto-de-prueba-de-32-caracteres!!'::text, '{"tarea":"fotos"}'::jsonb)$$,
  'pide solo la tarea de fotos');
select ok(not has_function_privilege('authenticated', 'moderacion.limpiar_fotos_lives()', 'execute')
  and not has_function_privilege('anon', 'moderacion.limpiar_fotos_lives()', 'execute'), 'el cliente no la ejecuta');

select * from finish();
rollback;
