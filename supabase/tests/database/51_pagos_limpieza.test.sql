-- Borrado de fotos privadas: la base avisa a la web solo si hay algo, y retoma una corrida cortada.
begin;
select plan(13);

delete from vault.secrets where name in ('pagos_limpieza_url','pagos_limpieza_secret');
delete from net.http_request_queue;

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.foto(f int) returns text language sql
as $$ select pg_temp.uid(5101) || '/' || pg_temp.uid(f) || '.jpg' $$;
create function pg_temp.pedidos() returns bigint language sql
as $$ select count(*) from net.http_request_queue $$;
create function pg_temp.lista() returns text[] language sql
as $$ select array(select f from public.fotos_qr_para_borrar(1000) f order by 1) $$;

insert into auth.users(id, phone_confirmed_at) values (pg_temp.uid(5101), now());
insert into public.usuarios(id, telefono, nombre_completo) values (pg_temp.uid(5101), '71005101', 'Nadia Vargas');

-- Un QR ya decidido, con sus seis fotos descartadas y todavía guardadas.
select set_config('request.jwt.claims', '{"sub":"' || pg_temp.uid(5101) || '"}', true);
insert into storage.objects(bucket_id, name) values ('qr-cobro', pg_temp.foto(7101));
insert into storage.objects(bucket_id, name) select 'revision-qr', pg_temp.foto(8200 + f) from generate_series(1,6) f;
select is(public.cargar_qr_cobro(pg_temp.foto(7101), 'qr-de-prueba-5101', (now() at time zone 'America/La_Paz')::date + 700, true, true)->>'ok',
  'true', 'carga el QR');
select is(public.enviar_fotos_qr((select id from public.qr_vendedor where vendedor_id = pg_temp.uid(5101)), 'Rosa Vargas',
  array(select pg_temp.foto(8200 + f) from generate_series(1,6) f))->>'ok', 'true', 'envía las fotos');

select vault.create_secret('http://web.invalid/api/pagos/limpieza','pagos_limpieza_url');
select vault.create_secret('secreto-de-prueba-de-32-caracteres!!','pagos_limpieza_secret');
select moderacion.avisar_limpieza_pagos();
select is(pg_temp.pedidos(), 0::bigint, 'en revisión no se borra nada: no avisa');

select moderacion.descartar_fotos((select id from public.qr_vendedor where vendedor_id = pg_temp.uid(5101)));
select moderacion.avisar_limpieza_pagos();
select results_eq($$select method::text, url, headers->>'Authorization' from net.http_request_queue$$,
  $$values ('POST'::text, 'http://web.invalid/api/pagos/limpieza'::text, 'Bearer secreto-de-prueba-de-32-caracteres!!'::text)$$,
  'con fotos para borrar, avisa con el secreto');
delete from net.http_request_queue;
select is(cardinality(pg_temp.lista()), 6, 'lista cada foto una sola vez');

-- La web borró y se cortó antes de confirmar: se siguen listando hasta confirmarlas.
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'revision-qr' and name like pg_temp.uid(5101) || '/%';
select is(cardinality(pg_temp.lista()), 6, 'borradas y sin confirmar, se vuelven a listar');
select moderacion.avisar_limpieza_pagos();
select is(pg_temp.pedidos(), 1::bigint, 'y se vuelve a avisar');
delete from net.http_request_queue;
select is((public.confirmar_fotos_qr_borradas(pg_temp.lista())->>'borradas')::int, 6, 'la corrida siguiente las confirma');
select isnt((select fotos_borradas_en from public.qr_vendedor where vendedor_id = pg_temp.uid(5101)), null, 'el QR dice que se borraron');
select moderacion.avisar_limpieza_pagos();
select is(pg_temp.pedidos(), 0::bigint, 'confirmadas, no avisa más');

-- Algo pendiente, pero sin los secretos cargados.
insert into storage.objects(bucket_id, name, created_at)
values ('revision-qr', pg_temp.foto(8301), now() - interval '25 hours');
delete from vault.secrets where name in ('pagos_limpieza_url','pagos_limpieza_secret');
select lives_ok('select moderacion.avisar_limpieza_pagos()', 'sin secretos no falla');

select is((select count(*)::int from cron.job where jobname = 'limpiar-fotos-pagos' and schedule = '* * * * *'), 1, 'cron cada minuto');
select ok(not has_function_privilege('anon','moderacion.avisar_limpieza_pagos()','execute')
  and not has_function_privilege('authenticated','moderacion.avisar_limpieza_pagos()','execute')
  and not has_function_privilege('authenticated','public.fotos_qr_para_borrar(integer)','execute')
  and has_function_privilege('service_role','public.fotos_qr_para_borrar(integer)','execute'), 'permisos');

select * from finish();
rollback;
