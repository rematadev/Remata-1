-- Restringir cuentas: cierra lives, cancela o libera reservas; pausas y recuperación siguen.
begin;
select plan(20);

-- 3001 vendedor A, 3002 vendedor B, 3003 comprador de A, 3004 comprador de B.
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, now() from generate_series(3001,3004) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7100' || n, 'Usuario ' || n from generate_series(3001,3004) as n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
select ('00000000-0000-0000-0000-00000000' || p)::uuid, ('00000000-0000-0000-0000-00000000' || v)::uuid,
       'otros','otros-otros','Producto ' || p,'buen_estado', e::public.estado_producto, 100
  from (values (3011,3001,'en_subasta'),(3012,3001,'borrador'),(3013,3002,'en_subasta')) as x(p,v,e);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en) values
  ('00000000-0000-0000-0000-000000003021','00000000-0000-0000-0000-000000003011','00000000-0000-0000-0000-000000003001','activa',100,now()-interval '1 hour',now()+interval '1 hour'),
  ('00000000-0000-0000-0000-000000003023','00000000-0000-0000-0000-000000003013','00000000-0000-0000-0000-000000003002','activa',100,now()-interval '1 hour',now()+interval '1 hour');
insert into public.lives(id,vendedor_id,titulo,estado) values
  ('00000000-0000-0000-0000-000000003031','00000000-0000-0000-0000-000000003001','Live A','en_vivo'),
  ('00000000-0000-0000-0000-000000003032','00000000-0000-0000-0000-000000003002','Live B','en_vivo');
-- Ya se mostraron antes de los casos de reserva.
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en) values
  ('00000000-0000-0000-0000-000000003041','00000000-0000-0000-0000-000000003031','00000000-0000-0000-0000-000000003011',150,2,now()),
  ('00000000-0000-0000-0000-000000003042','00000000-0000-0000-0000-000000003031','00000000-0000-0000-0000-000000003012',80,1,now()),
  ('00000000-0000-0000-0000-000000003043','00000000-0000-0000-0000-000000003032','00000000-0000-0000-0000-000000003013',150,1,now());

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003003"}';
select public.reservar_producto_live('00000000-0000-0000-0000-000000003041',150);
select public.reservar_producto_live('00000000-0000-0000-0000-000000003042',80);
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003004"}';
select public.reservar_producto_live('00000000-0000-0000-0000-000000003043',150);
select public.reportar_pago_reserva((select id from public.live_reservas));
reset role;
select is((select count(*)::int from public.live_reservas where estado='abierta'), 3, 'tres reservas abiertas');

-- Comprador restringido: se libera incluso tras "ya pagué" y la subasta se reanuda.
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000003004','en_revision');
select is((select estado::text from public.live_reservas where comprador_id='00000000-0000-0000-0000-000000003004'), 'liberada', 'reserva liberada');
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000003023'), 'activa', 'subasta reanudada');
select is((select estado::text from public.productos where id='00000000-0000-0000-0000-000000003013'), 'en_subasta', 'producto a la venta');
select is((select estado::text from public.lives where id='00000000-0000-0000-0000-000000003032'), 'en_vivo', 'el live ajeno sigue');

-- Vendedor restringido con producto reservado.
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000003001','en_revision');
select is((select estado::text from public.lives where id='00000000-0000-0000-0000-000000003031'), 'finalizado', 'live terminado');
select is((select count(*)::int from public.live_reservas where vendedor_id='00000000-0000-0000-0000-000000003001' and estado='cancelada'), 2, 'reservas canceladas');
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000003021'), 'cancelada', 'la pausa de moderación cancela la subasta');
select is((select count(*)::int from moderacion.pausas where subasta_id='00000000-0000-0000-0000-000000003021'), 1, 'queda como pausa a resolver');
select is((select estado::text from public.productos where id='00000000-0000-0000-0000-000000003011'), 'archivado', 'producto archivado por la pausa');
select is((select estado::text from public.productos where id='00000000-0000-0000-0000-000000003012'), 'borrador', 'el otro vuelve a borrador');
select is((select count(*)::int from public.live_productos where estado='reservado'), 0, 'nada queda reservado');

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003001"}';
select is(public.confirmar_pago_reserva('00000000-0000-0000-0000-000000009999')->>'codigo', 'CUENTA_RESTRINGIDA', 'restringido no confirma');
select is(public.iniciar_live('00000000-0000-0000-0000-000000003031')->>'codigo', 'CUENTA_RESTRINGIDA', 'restringido no inicia');
select is((select count(*)::int from public.lives), 0, 'restringido no lee lives');
reset role;
delete from moderacion.cuentas where usuario_id='00000000-0000-0000-0000-000000003001';
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003001"}';
select is((select count(*)::int from public.mis_pausas()), 1, 'recupera su pausa');
select isnt(public.resolver_pausa('00000000-0000-0000-0000-000000003021','reiniciar',6), null, 'reinicia la subasta');

-- Vendedor baneado con un live en preparación: también se cierra.
select public.crear_live('En preparación');
reset role;
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000003001','baneada');
select is((select count(*)::int from public.lives where vendedor_id='00000000-0000-0000-0000-000000003001' and estado<>'finalizado'), 0, 'sin lives abiertos');
select is((select count(*)::int from pg_trigger where tgrelid='moderacion.cuentas'::regclass and tgname in ('cerrar_lives','pausar_ventas')), 2, 'ambos triggers');
select ok('cerrar_lives' < 'pausar_ventas', 'libera antes de pausar');

select * from finish();
rollback;
