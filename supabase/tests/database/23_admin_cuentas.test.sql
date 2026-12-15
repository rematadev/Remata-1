begin;
select plan(12);
insert into auth.users(id,email) values
  ('00000000-0000-0000-0000-000000002301','admin23@test.local'),
  ('00000000-0000-0000-0000-000000002302','user23@test.local');
insert into public.usuarios(id,telefono,nombre_completo) values
  ('00000000-0000-0000-0000-000000002301','71002301','Admin Test'),
  ('00000000-0000-0000-0000-000000002302','71002302','Usuario Test23');
insert into moderacion.administradores(usuario_id) values ('00000000-0000-0000-0000-000000002301');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002302"}';
select is(public.moderar_cuenta('00000000-0000-0000-0000-000000002301','baneada','Test'),false,'non-admin denied');
select is((select count(*)::int from public.buscar_cuentas_admin('Test23')),0,'search private');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002301"}';
select is((select count(*)::int from public.buscar_cuentas_admin('Test23')),1,'admin search');
select is(public.moderar_cuenta('00000000-0000-0000-0000-000000002301','baneada','Test'),false,'self ban denied');
select is(public.moderar_cuenta('00000000-0000-0000-0000-000000002302','baneada',' '),false,'reason required');
select is(public.moderar_cuenta('00000000-0000-0000-0000-000000002302','en_revision','Test'),true,'suspend');
select is(public.moderar_cuenta('00000000-0000-0000-0000-000000002302','en_revision','Test'),false,'no duplicate');
select is(public.moderar_cuenta('00000000-0000-0000-0000-000000002302','baneada','Test'),true,'ban');
select is(public.moderar_cuenta('00000000-0000-0000-0000-000000002302','reactivar','Test'),true,'lift');
select is((select count(*)::int from public.historial_admin() where objetivo_id='00000000-0000-0000-0000-000000002302'),3,'only changes logged');
reset role;
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002301','en_revision');
set local role authenticated;
select is(public.moderar_cuenta('00000000-0000-0000-0000-000000002302','baneada','Test'),false,'restricted admin denied');
select is((select count(*)::int from public.historial_admin()),0,'history private');
select * from finish();
rollback;
