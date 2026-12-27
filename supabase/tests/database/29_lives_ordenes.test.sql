-- Confirmar el pago: venta, subasta cancelada, avisos, orden y coordinación.
begin;
select plan(35);

-- 2901 vendedor, 2902 comprador, 2903 y 2904 postores.
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, now() from generate_series(2901,2904) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7100' || n, 'Usuario ' || n from generate_series(2901,2904) as n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '00000000-0000-0000-0000-000000002901','otros','otros-otros',
       'Producto ' || n,'buen_estado', (case when n = 2911 then 'en_subasta' else 'borrador' end)::public.estado_producto, 100
  from generate_series(2910,2912) as n;
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,total_pujas,ganador_id,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002921','00000000-0000-0000-0000-000000002911','00000000-0000-0000-0000-000000002901',
  'activa',180,4,'00000000-0000-0000-0000-000000002904',now()-interval '1 hour',now()+interval '1 hour');
insert into public.pujas(subasta_id,comprador_id,monto)
select '00000000-0000-0000-0000-000000002921', ('00000000-0000-0000-0000-00000000' || c)::uuid, m
  from (values (2903,120),(2902,140),(2903,160),(2904,180)) as x(c,m);
insert into public.lives(id,vendedor_id,titulo,estado) values
  ('00000000-0000-0000-0000-000000002930','00000000-0000-0000-0000-000000002901','Live órdenes','en_vivo');
-- Ya se mostraron antes de los casos de reserva.
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en) values
  ('00000000-0000-0000-0000-000000002940','00000000-0000-0000-0000-000000002930','00000000-0000-0000-0000-000000002910',50,2,now()),
  ('00000000-0000-0000-0000-000000002941','00000000-0000-0000-0000-000000002930','00000000-0000-0000-0000-000000002911',200,3,now()),
  ('00000000-0000-0000-0000-000000002942','00000000-0000-0000-0000-000000002930','00000000-0000-0000-0000-000000002912',60,3,now());

insert into public.envios_config(vendedor_id, direccion_retiro, paga, retiro_en_persona)
values ('00000000-0000-0000-0000-000000002901', 'Calle Retiro 1', 'comprador', true);
insert into public.envios_franjas(vendedor_id, dia, desde, hasta)
select '00000000-0000-0000-0000-000000002901', d, 0, 24 from generate_series(1,7) d;

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002902"}';
select public.reservar_producto_live('00000000-0000-0000-0000-000000002940',50);
select public.reservar_producto_live('00000000-0000-0000-0000-000000002941',200);
select is(public.confirmar_pago_reserva((select id from public.live_reservas where precio=200))->>'codigo', 'RESERVA_NO_ENCONTRADA', 'el comprador no confirma');

set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002901"}';
select is(public.confirmar_pago_reserva((select id from public.live_reservas where precio=200))->>'ok', 'true', 'vendedor confirma');
select is(public.confirmar_pago_reserva((select id from public.live_reservas where precio=200))->>'codigo', 'RESERVA_CERRADA', 'una sola vez');
select is(public.confirmar_pago_reserva((select id from public.live_reservas where precio=50))->>'ok', 'true', 'confirma sin subasta');

reset role;
select is((select estado::text from public.productos where id='00000000-0000-0000-0000-000000002911'), 'vendido', 'producto vendido');
select results_eq($$select estado::text, ganador_id, finalizada_real_en is not null from public.subastas where id='00000000-0000-0000-0000-000000002921'$$,
  $$values ('cancelada'::text, null::uuid, true)$$, 'subasta cancelada');
select results_eq($$select usuario_id from public.avisos_postores order by usuario_id$$,
  $$values ('00000000-0000-0000-0000-000000002903'::uuid), ('00000000-0000-0000-0000-000000002904'::uuid)$$, 'un aviso por postor, sin el comprador');
select results_eq($$select subasta_id, comprador_id, vendedor_id, monto, comision, estado::text, live_reserva_id is not null from public.ordenes where vendedor_id='00000000-0000-0000-0000-000000002901' order by monto$$,
  $$values (null::uuid,'00000000-0000-0000-0000-000000002902'::uuid,'00000000-0000-0000-0000-000000002901'::uuid,50.00::numeric(12,2),5.00::numeric(12,2),'pendiente_coordinacion'::text,true),
           (null::uuid,'00000000-0000-0000-0000-000000002902'::uuid,'00000000-0000-0000-0000-000000002901'::uuid,200.00::numeric(12,2),14.00::numeric(12,2),'pendiente_coordinacion'::text,true)$$,
  'órdenes con comisión 7% mínimo 5');
select results_eq($$select estado::text, comprador_nombre, vence_en from public.live_productos where id='00000000-0000-0000-0000-000000002941'$$,
  $$values ('vendido'::text,'Usuario 2.'::text,null::timestamptz)$$, 'vendido en el live');
select is(public.finalizar_subastas_vencidas(), 0, 'la cancelada no se cierra');
select throws_ok($$insert into public.ordenes(producto_id,vendedor_id,comprador_id,monto,comision)
  values ('00000000-0000-0000-0000-000000002912','00000000-0000-0000-0000-000000002901','00000000-0000-0000-0000-000000002902',10,5)$$,
  '23514', null, 'una orden necesita subasta o reserva');

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002902"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002941',200)->>'codigo', 'PRODUCTO_VENDIDO', 'vendido no se reserva');
select throws_ok($$insert into public.avisos_postores(usuario_id,producto_id,mensaje) values ('00000000-0000-0000-0000-000000002902','00000000-0000-0000-0000-000000002911','x')$$, '42501', null, 'sin insert de avisos');
select is((select count(*)::int from public.avisos_postores), 0, 'el comprador no ve avisos ajenos');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002901"}';
select is((select count(*)::int from public.avisos_postores), 0, 'el vendedor tampoco');
select is(public.actualizar_precio_live('00000000-0000-0000-0000-000000002941',300)->>'codigo', 'PRODUCTO_VENDIDO', 'no edita vendido');
select throws_ok($$insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002910','00000000-0000-0000-0000-000000002901','activa',100,now(),now()+interval '1 hour')$$,
  '42501', null, 'no se subasta lo vendido en live');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002903"}';
select is((select count(*)::int from public.avisos_postores), 1, 'el postor ve el suyo');
reset role;
create temporary table a as select id from public.avisos_postores where usuario_id='00000000-0000-0000-0000-000000002904';
grant select on a to authenticated;
set local role authenticated;
select is(public.marcar_aviso_leido((select id from a))->>'codigo', 'AVISO_NO_ENCONTRADO', 'no marca ajenos');
select is(public.marcar_aviso_leido((select id from public.avisos_postores))->>'ok', 'true', 'marca el propio');
select ok((select leido_en is not null from public.avisos_postores), 'quedó leído');
select throws_ok($$update public.avisos_postores set leido_en=null$$, '42501', null, 'sin update directo');

-- Coordinación de la orden de live termina en pago_confirmado.
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002902"}';
select is(public.elegir_horario((select id from public.ordenes where monto=200),'pickup',null,
    (date_trunc('hour', now() at time zone 'America/La_Paz') + interval '5 hours') at time zone 'America/La_Paz')->>'ok', 'true', 'elige');
select ok((select confirmado_comprador_en is not null and confirmado_vendedor_en is not null from public.coordinacion_entrega
  where orden_id = (select id from public.ordenes where monto=200)), 'quedan las dos confirmaciones');
select is((select estado::text from public.ordenes where monto=200), 'pago_confirmado', 'live termina en pago_confirmado');

-- La orden de subasta conserva su comportamiento.
reset role;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
values ('00000000-0000-0000-0000-000000002913','00000000-0000-0000-0000-000000002901','otros','otros-otros','Subastado','buen_estado','en_subasta',100);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,total_pujas,ganador_id,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002923','00000000-0000-0000-0000-000000002913','00000000-0000-0000-0000-000000002901',
  'activa',300,1,'00000000-0000-0000-0000-000000002902',now()-interval '1 hour',now()-interval '1 second');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002923'), 1, 'cierra la subasta');
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002902"}';
select public.elegir_horario((select id from public.ordenes where monto=300),'pickup',null,
  (date_trunc('hour', now() at time zone 'America/La_Paz') + interval '5 hours') at time zone 'America/La_Paz');
select is((select estado::text from public.ordenes where monto=300), 'pago_pendiente', 'subasta termina en pago_pendiente');

-- Confirmar fuera de plazo.
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002902"}';
select public.reservar_producto_live('00000000-0000-0000-0000-000000002942',60);
reset role;
update public.live_reservas set vence_en=clock_timestamp()-interval '1 second' where estado='abierta';
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002901"}';
select is(public.confirmar_pago_reserva((select id from public.live_reservas where precio=60))->>'codigo', 'RESERVA_VENCIDA', 'tarde no confirma');
reset role;
select is((select estado::text from public.live_reservas where precio=60), 'vencida', 'queda vencida');
select is((select estado::text from public.productos where id='00000000-0000-0000-0000-000000002912'), 'borrador', 'vuelve a la venta');
select is((select count(*)::int from public.ordenes where monto=60), 0, 'sin orden');
select is((select count(*)::int from pg_publication_tables where pubname='supabase_realtime' and tablename='avisos_postores'), 1, 'avisos en realtime');
select col_is_unique('public','ordenes','live_reserva_id','una orden por reserva');
select col_is_unique('public','ordenes','subasta_id','una orden por subasta');
select col_is_null('public','ordenes','subasta_id','orden sin subasta permitida');

select * from finish();
rollback;
