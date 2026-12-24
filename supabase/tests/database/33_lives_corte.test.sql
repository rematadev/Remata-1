-- Corte automático: al finalizar un live con canal, la base avisa a la app web.
begin;
select plan(17);

delete from vault.secrets where name in ('lives_limpieza_url','lives_limpieza_secret');

insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, now() from generate_series(3301,3304) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7100' || n, 'Usuario ' || n
  from generate_series(3301,3304) as n;
insert into public.lives(id,vendedor_id,titulo,estado)
select ('00000000-0000-0000-0000-00000000' || (n + 10))::uuid, ('00000000-0000-0000-0000-00000000' || n)::uuid, 'Live ' || n, 'en_vivo'
  from generate_series(3301,3304) as n;
insert into public.live_canales(live_id,channel_arn,ingest_endpoint,stream_key)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, 'arn-' || n, 'ingest', 'sk'
  from unnest(array[3311,3312,3313]) as n;

create function pg_temp.como(n int) returns void language sql
as $$ select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000' || n || '"}', true) $$;
create function pg_temp.finalizar(n int) returns jsonb language sql
as $$ select public.finalizar_live(('00000000-0000-0000-0000-00000000' || n)::uuid) $$;
create function pg_temp.pedidos() returns bigint language sql
as $$ select count(*) from net.http_request_queue $$;
delete from net.http_request_queue;

-- Sin secretos en Vault no hace nada.
set local role authenticated;
select pg_temp.como(3301);
select is(pg_temp.finalizar(3311)->>'ok', 'true', 'sin secretos, finaliza igual');
reset role;
select lives_ok($$select moderacion.reintentar_limpieza_lives()$$, 'sin secretos, el reintento no falla');
select is(pg_temp.pedidos(), 0::bigint, 'sin secretos no pide nada');

select vault.create_secret('http://web.invalid/api/lives/limpieza','lives_limpieza_url');
select vault.create_secret('secreto-de-prueba-de-32-caracteres!!','lives_limpieza_secret');

-- Reintento del cron: solo mientras hay canales pendientes.
select moderacion.reintentar_limpieza_lives();
select results_eq($$select method::text, url, headers->>'Authorization' from net.http_request_queue$$,
  $$values ('POST'::text, 'http://web.invalid/api/lives/limpieza'::text, 'Bearer secreto-de-prueba-de-32-caracteres!!'::text)$$,
  'con un pendiente, pide la limpieza con el secreto');
delete from net.http_request_queue;
delete from public.live_canales where live_id='00000000-0000-0000-0000-000000003311';
select moderacion.reintentar_limpieza_lives();
select is(pg_temp.pedidos(), 0::bigint, 'sin pendientes no pide nada');
select is((select count(*)::int from cron.job where jobname='reintentar-limpieza-lives' and schedule='* * * * *'), 1, 'cron cada minuto');

-- El vendedor finaliza: aviso inmediato.
set local role authenticated;
select pg_temp.como(3302);
select pg_temp.finalizar(3312);
reset role;
select is(pg_temp.pedidos(), 1::bigint, 'finalizar_live avisa al instante');
delete from net.http_request_queue;
update public.lives set titulo='Otro' where id='00000000-0000-0000-0000-000000003312';
update public.lives set estado='finalizado' where id='00000000-0000-0000-0000-000000003312';
select is(pg_temp.pedidos(), 0::bigint, 'tocar un live ya finalizado no repite el aviso');

-- Restringir la cuenta finaliza el live y avisa; el finalizarLive propio ya no puede.
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000003303','en_revision');
select is(pg_temp.pedidos(), 1::bigint, 'la restricción avisa');
set local role authenticated;
select pg_temp.como(3303);
select is(pg_temp.finalizar(3313)->>'codigo', 'CUENTA_RESTRINGIDA', 'el restringido no puede finalizar por su cuenta');
reset role;
delete from net.http_request_queue;

-- Sin canal no hay aviso.
set local role authenticated;
select pg_temp.como(3304);
select pg_temp.finalizar(3314);
reset role;
select is(pg_temp.pedidos(), 0::bigint, 'sin canal no avisa');

-- Un fallo al pedir no frena ni a finalizar_live ni a la moderación.
create function pg_temp.romper() returns trigger language plpgsql
as $$ begin raise exception 'pg_net roto'; end $$;
create trigger romper before insert on net.http_request_queue for each row execute function pg_temp.romper();
update public.lives set estado='en_vivo' where id in ('00000000-0000-0000-0000-000000003312','00000000-0000-0000-0000-000000003314');
insert into public.live_canales(live_id,channel_arn,ingest_endpoint,stream_key)
values ('00000000-0000-0000-0000-000000003314','arn-3314','ingest','sk');
set local role authenticated;
select pg_temp.como(3302);
select is(pg_temp.finalizar(3312)->>'ok', 'true', 'finalizar_live no falla si el aviso falla');
reset role;
select lives_ok($$insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000003304','baneada')$$,
  'la moderación no falla si el aviso falla');
select is((select estado::text from public.lives where id='00000000-0000-0000-0000-000000003314'), 'finalizado', 'y el live queda finalizado');

-- Internas: ni anon ni authenticated.
select ok(not has_function_privilege('anon','moderacion.avisar_limpieza_lives()','execute')
  and not has_function_privilege('authenticated','moderacion.avisar_limpieza_lives()','execute'), 'avisar es interna');
select ok(not has_function_privilege('anon','moderacion.reintentar_limpieza_lives()','execute')
  and not has_function_privilege('authenticated','moderacion.reintentar_limpieza_lives()','execute'), 'reintentar es interna');
select ok(not has_function_privilege('anon','moderacion.cortar_video_live()','execute')
  and not has_function_privilege('authenticated','moderacion.cortar_video_live()','execute'), 'el trigger es interno');

select * from finish();
rollback;
