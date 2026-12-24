-- Bucket de fotos de productos: quién sube, dónde, cuánto, y qué fotos quedan huérfanas.
begin;
select plan(19);

-- 3401 y 3402 verificados, 3403 sin verificar, 3404 restringido.
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, case when n <> 3403 then now() end
  from generate_series(3401,3404) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7100' || n, 'Usuario ' || n
  from generate_series(3401,3404) as n;
insert into moderacion.cuentas(usuario_id, estado) values ('00000000-0000-0000-0000-000000003404','en_revision');

create function pg_temp.uid(n int) returns text language sql
as $$ select '00000000-0000-0000-0000-00000000' || n $$;
create function pg_temp.ruta(dueno int, i int, ext text default 'jpg') returns text language sql
as $$ select pg_temp.uid(dueno) || '/aaaaaaaa-0000-0000-0000-' || lpad(i::text, 12, '0') || '.' || ext $$;
create function pg_temp.subir(ruta text) returns void language sql
as $$ insert into storage.objects(bucket_id, name) values ('fotos-productos', ruta) $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', format('{"sub":"%s"}', pg_temp.uid(n)), true) $$;

select results_eq(
  $$select public, file_size_limit, allowed_mime_types from storage.buckets where id='fotos-productos'$$,
  $$values (true, 5242880::bigint, array['image/jpeg','image/png','image/webp'])$$,
  'bucket público, 5 MB, solo JPEG, PNG y WebP');

set local role authenticated;
select pg_temp.como(3401);
select lives_ok($$select pg_temp.subir(pg_temp.ruta(3401, 1))$$, 'sube en su carpeta');
select lives_ok($$select pg_temp.subir(pg_temp.ruta(3401, 2, 'webp'))$$, 'webp también');
select throws_ok($$select pg_temp.subir(pg_temp.ruta(3402, 3))$$, '42501', null, 'no en la carpeta de otro');
select throws_ok($$select pg_temp.subir(pg_temp.ruta(3401, 4, 'svg'))$$, '42501', null, 'no .svg');
select throws_ok($$select pg_temp.subir(pg_temp.ruta(3401, 5, 'html'))$$, '42501', null, 'no .html');
select throws_ok($$select pg_temp.subir(pg_temp.uid(3401) || '/sub/aaaaaaaa-0000-0000-0000-000000000006.jpg')$$,
  '42501', null, 'no subcarpetas');
-- Sin política de UPDATE no se pisa ni se mueve nada (RLS deja 0 filas, sin error).
select lives_ok($$update storage.objects set name = pg_temp.ruta(3401, 7) where bucket_id='fotos-productos'$$, 'mover no falla');
select is((select count(*)::int from pg_policies where schemaname='storage' and tablename='objects'
   and policyname like 'fotos_productos%' and cmd in ('UPDATE','DELETE','ALL')), 0, 'no hay política de UPDATE ni DELETE');
select pg_temp.como(3403);
select throws_ok($$select pg_temp.subir(pg_temp.ruta(3403, 8))$$, '42501', null, 'sin verificar no sube');
select pg_temp.como(3404);
select throws_ok($$select pg_temp.subir(pg_temp.ruta(3404, 9))$$, '42501', null, 'restringido no sube');
set local role anon;
set local request.jwt.claims='{}';
select throws_ok($$select pg_temp.subir(pg_temp.ruta(3401, 10))$$, '42501', null, 'anon no sube');

-- La restricción rige también fuera de RLS (URL firmada: la escritura final es privilegiada).
reset role;
select throws_ok($$select pg_temp.subir(pg_temp.ruta(3404, 11))$$, '42501', null, 'restringido tampoco con URL firmada');
select is((select count(*)::int from storage.objects where name = pg_temp.ruta(3401, 1)), 1, 'la foto sigue donde estaba');

-- Tope de 60 fotos en 24 horas. 3402 ya tiene una vieja, que no cuenta.
insert into storage.objects(bucket_id, name, created_at) values ('fotos-productos', pg_temp.ruta(3402, 100), now() - interval '25 hours');
select pg_temp.subir(pg_temp.ruta(3402, i)) from generate_series(1,59) as i;
set local role authenticated;
select pg_temp.como(3402);
select lives_ok($$select pg_temp.subir(pg_temp.ruta(3402, 60))$$, 'la número 60 entra');
select throws_ok($$select pg_temp.subir(pg_temp.ruta(3402, 61))$$, '42501',
  'Llegaste al límite de 60 fotos en 24 horas.', 'la 61 no');
select throws_ok($$select public.fotos_producto_huerfanas(10)$$, '42501', null, 'el cliente no lista huérfanas');
select pg_temp.como(3401);
select lives_ok($$select pg_temp.subir(pg_temp.ruta(3401, 12))$$, 'el tope es por usuario');

-- Huérfanas: más de 24 horas y ningún producto las usa.
reset role;
insert into storage.objects(bucket_id, name, created_at) values
  ('fotos-productos', pg_temp.ruta(3401, 101), now() - interval '25 hours');
insert into public.productos(vendedor_id,categoria_id,subcategoria_id,titulo,condicion,precio_base,fotos)
values (pg_temp.uid(3402)::uuid,'otros','otros-otros','Con foto vieja','buen_estado',10,
  jsonb_build_array('https://x.supabase.co/storage/v1/object/public/fotos-productos/' || pg_temp.ruta(3402, 100)));
set local role service_role;
select results_eq($$select * from public.fotos_producto_huerfanas(10)$$,
  $$values (pg_temp.ruta(3401, 101))$$, 'solo la vieja sin usar');

select * from finish();
rollback;
