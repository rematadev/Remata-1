begin;
select plan(13);
insert into auth.users(id) values ('00000000-0000-0000-0000-000000002001'), ('00000000-0000-0000-0000-000000002002');
insert into public.usuarios(id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-000000002001','71002001','Seller Test'),
  ('00000000-0000-0000-0000-000000002002','71002002','Buyer Test');
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
values ('00000000-0000-0000-0000-000000002003','00000000-0000-0000-0000-000000002001','otros','otros-otros','Prueba dual','buen_estado','en_subasta',100);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,total_pujas,ganador_id,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002004','00000000-0000-0000-0000-000000002003','00000000-0000-0000-0000-000000002001',
  'activa',180,1,'00000000-0000-0000-0000-000000002002',now()-interval '1 hour',now()-interval '1 minute');
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002001','en_revision');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002004'),0,'seller review holds sale');
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002002','en_revision');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002004'),0,'both under review');
select is((select count(*)::int from public.ordenes where subasta_id='00000000-0000-0000-0000-000000002004'),0,'no premature order');
update public.subastas set precio_actual=140, ganador_id=null where id='00000000-0000-0000-0000-000000002004';
delete from moderacion.cuentas where usuario_id in ('00000000-0000-0000-0000-000000002001','00000000-0000-0000-0000-000000002002');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002004'),1,'release once');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002004'),0,'idempotent');
select is((select count(*)::int from public.ordenes where subasta_id='00000000-0000-0000-0000-000000002004'
  and comprador_id='00000000-0000-0000-0000-000000002002' and monto=180),1,'frozen winner and price');
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
values ('00000000-0000-0000-0000-000000002005','00000000-0000-0000-0000-000000002001','otros','otros-otros','Prueba baneo','buen_estado','en_subasta',100);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,total_pujas,ganador_id,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002006','00000000-0000-0000-0000-000000002005','00000000-0000-0000-0000-000000002001',
  'activa',200,1,'00000000-0000-0000-0000-000000002002',now()-interval '1 hour',now()-interval '1 minute');
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002002','en_revision');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002006'),0,'buyer review holds sale');
set local role anon;
select is((select count(*)::int from public.subastas where id='00000000-0000-0000-0000-000000002006'),0,'held result stays private');
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002001"}';
select is((select count(*)::int from public.mis_resultados_retenidos() where id='00000000-0000-0000-0000-000000002006'),1,'seller receives hold notice');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002002"}';
select is((select count(*)::int from public.mis_resultados_retenidos()),0,'buyer cannot read seller notices');
reset role;
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002001','baneada');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002006'),1,'seller ban overrides buyer review');
select is((select estado::text from public.productos where id='00000000-0000-0000-0000-000000002005'),'archivado','archive product');
select is((select count(*)::int from public.ordenes where subasta_id='00000000-0000-0000-0000-000000002006'),0,'no reassignment');
select * from finish();
rollback;
