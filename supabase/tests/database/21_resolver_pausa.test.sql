begin;
select plan(23);
insert into auth.users(id) values ('00000000-0000-0000-0000-000000002001'), ('00000000-0000-0000-0000-000000002002');
insert into public.usuarios(id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-000000002001','71002001','Seller Test'),
  ('00000000-0000-0000-0000-000000002002','71002002','Buyer Test');
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
values ('00000000-0000-0000-0000-000000002003','00000000-0000-0000-0000-000000002001','otros','otros-otros','Prueba dual','buen_estado','en_subasta',100);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,total_pujas,ganador_id,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002004','00000000-0000-0000-0000-000000002003','00000000-0000-0000-0000-000000002001',
  'activa',180,1,'00000000-0000-0000-0000-000000002002',now()-interval '1 hour',now()+interval '1 hour');
insert into public.pujas(subasta_id,comprador_id,monto) values ('00000000-0000-0000-0000-000000002004','00000000-0000-0000-0000-000000002002',180);
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002001','en_revision');
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000002004'),'cancelada','paused');
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002001"}';
select is((select count(*)::int from public.mis_pausas()),0,'suspended seller denied');
select is(public.resolver_pausa('00000000-0000-0000-0000-000000002004','reiniciar',6),null::uuid,'suspended seller cannot restart');
reset role;
delete from moderacion.cuentas where usuario_id='00000000-0000-0000-0000-000000002001';
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002002"}';
select is((select count(*)::int from public.mis_pausas()),0,'private pending list');
select is(public.resolver_pausa('00000000-0000-0000-0000-000000002004','reiniciar',6),null::uuid,'other seller refused');
select is((select count(*)::int from public.subastas where id='00000000-0000-0000-0000-000000002004'),0,'not automatically visible');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002001"}';
select is((select count(*)::int from public.mis_pausas()),1,'seller sees pause');
select is(public.resolver_pausa('00000000-0000-0000-0000-000000002004','reiniciar',2),null::uuid,'invalid duration');
select is(public.resolver_pausa('00000000-0000-0000-0000-000000002004','reiniciar'),null::uuid,'missing duration');
create temporary table nueva as select public.resolver_pausa('00000000-0000-0000-0000-000000002004','reiniciar',6) as id;
select is(public.resolver_pausa('00000000-0000-0000-0000-000000002004','reiniciar',6),null::uuid,'no duplicate');
reset role;
select is((select count(*)::int from public.subastas s join nueva n using(id) where s.precio_actual=100 and s.total_pujas=0 and s.ganador_id is null and s.estado='activa'),1,'fresh auction');
select is((select finaliza_en-inicia_en from public.subastas join nueva using(id)),interval '6 hours','selected duration');
select is((select count(*)::int from public.pujas where subasta_id=(select id from nueva)),0,'no transferred bids');
select is((select count(*)::int from public.pujas where subasta_id='00000000-0000-0000-0000-000000002004' and monto=180),1,'bid retained');
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002001','en_revision');
delete from moderacion.cuentas where usuario_id='00000000-0000-0000-0000-000000002001';
set local role authenticated;
select is(public.resolver_pausa((select id from nueva),'archivar'),(select id from nueva),'archive only');
select is(public.resolver_pausa((select id from nueva),'reiniciar',6),null::uuid,'archive is final');
select is((select count(*)::int from public.mis_pausas()),0,'nothing left');
reset role;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
values ('00000000-0000-0000-0000-000000002005','00000000-0000-0000-0000-000000002001','otros','otros-otros','Aviso al vendedor','buen_estado','en_subasta',100);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,total_pujas,ganador_id,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002006','00000000-0000-0000-0000-000000002005','00000000-0000-0000-0000-000000002001',
  'activa',180,1,'00000000-0000-0000-0000-000000002002',now()-interval '1 hour',now()-interval '1 minute');
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002002','en_revision');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002006'),0,'held result');
set local role authenticated;
select is((select count(*)::int from public.mis_pausas()),0,'held sale excluded');
select is(public.resolver_pausa('00000000-0000-0000-0000-000000002006','reiniciar',6),null::uuid,'cannot restart held result');
reset role;
delete from moderacion.cuentas where usuario_id='00000000-0000-0000-0000-000000002002';
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002006'),1,'order created');
set local role authenticated;
select is(public.resolver_pausa('00000000-0000-0000-0000-000000002006','archivar'),null::uuid,'sale with order refused');
reset role;
select is((select count(*)::int from public.ordenes where subasta_id='00000000-0000-0000-0000-000000002006' and monto=180),1,'order unchanged');
select * from finish();
rollback;
