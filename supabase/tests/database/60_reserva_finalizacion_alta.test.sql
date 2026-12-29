begin;
select plan(9);
insert into auth.users (id, phone) values (md5('alta')::uuid, '59171064209');
insert into public.usuarios (id, telefono, nombre_completo, es_vendedor)
values (md5('alta')::uuid, '71064209', 'Alta de prueba', false);
select ok(not has_function_privilege('anon', 'public.reservar_finalizacion_alta(uuid,uuid,boolean)', 'execute'), 'anon cannot reserve');
select ok(not has_function_privilege('authenticated', 'public.reservar_finalizacion_alta(uuid,uuid,boolean)', 'execute'), 'authenticated cannot reserve');
set local role service_role;
select ok(public.reservar_finalizacion_alta(md5('alta')::uuid, md5('a')::uuid, false), 'first request reserves account');
select ok(not public.reservar_finalizacion_alta(md5('alta')::uuid, md5('b')::uuid, false), 'second request cannot enter');
select ok(not public.reservar_finalizacion_alta(md5('alta')::uuid, md5('b')::uuid, true), 'second request cannot unlock first');
select ok(public.reservar_finalizacion_alta(md5('alta')::uuid, md5('a')::uuid, true), 'owner can release after failure');
select ok(public.reservar_finalizacion_alta(md5('alta')::uuid, md5('b')::uuid, false), 'retry reserves again');
update public.usuarios set nombre_usuario = 'alta_lista' where id = md5('alta')::uuid;
select ok(public.reservar_finalizacion_alta(md5('alta')::uuid, md5('b')::uuid, true), 'release after completion');
select ok(not public.reservar_finalizacion_alta(md5('alta')::uuid, md5('c')::uuid, false), 'completed profile cannot reserve again');
reset role;
select * from finish();
rollback;
