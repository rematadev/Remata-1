-- Reserva "primero gana", pausa de la subasta, liberación y vencimiento.
begin;
select plan(64);

-- 2801 vendedor, 2802 y 2803 compradores, 2804 postor, 2805 sin verificar, 2806 restringido.
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, case when n <> 2805 then now() end
  from generate_series(2801,2806) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7100' || n, 'Usuario ' || n
  from generate_series(2801,2806) as n;
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002806','en_revision');
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '00000000-0000-0000-0000-000000002801','otros','otros-otros',
       'Producto ' || n,'buen_estado', (case when n = 2811 then 'en_subasta' else 'borrador' end)::public.estado_producto, 100
  from generate_series(2810,2812) as n;
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,total_pujas,ganador_id,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002821','00000000-0000-0000-0000-000000002811','00000000-0000-0000-0000-000000002801',
  'activa',180,1,'00000000-0000-0000-0000-000000002804',now()-interval '1 hour',now()+interval '30 seconds');
insert into public.pujas(subasta_id,comprador_id,monto) values
  ('00000000-0000-0000-0000-000000002821','00000000-0000-0000-0000-000000002804',180);
insert into public.lives(id,vendedor_id,titulo,estado) values
  ('00000000-0000-0000-0000-000000002830','00000000-0000-0000-0000-000000002801','Live reservas','en_vivo');
-- Ya se mostraron antes de los casos de reserva.
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en) values
  ('00000000-0000-0000-0000-000000002840','00000000-0000-0000-0000-000000002830','00000000-0000-0000-0000-000000002810',90,2,now()),
  ('00000000-0000-0000-0000-000000002841','00000000-0000-0000-0000-000000002830','00000000-0000-0000-0000-000000002811',200,3,now()),
  ('00000000-0000-0000-0000-000000002842','00000000-0000-0000-0000-000000002830','00000000-0000-0000-0000-000000002812',50,3,now());
update public.lives set producto_mostrado_id='00000000-0000-0000-0000-000000002841' where id='00000000-0000-0000-0000-000000002830';

select has_table('public','live_reservas','live_reservas existe');

set local role anon;
select throws_ok($$select public.reservar_producto_live('00000000-0000-0000-0000-000000002840',90)$$, '42501', null, 'anon no reserva');
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002801"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002840',90)->>'codigo', 'PROPIO_PRODUCTO', 'el vendedor no compra');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002805"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002840',90)->>'codigo', 'NO_VERIFICADO', 'sin verificar no');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002806"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002840',90)->>'codigo', 'CUENTA_RESTRINGIDA', 'restringido no');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002802"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000009999',90)->>'codigo', 'PRODUCTO_NO_ENCONTRADO', 'producto inexistente');
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002840',80) - 'error',
  '{"ok":false,"codigo":"PRECIO_CAMBIO","precio":90.00}'::jsonb, 'precio distinto devuelve el nuevo');
reset role;
select is((select count(*)::int from public.live_reservas), 0, 'ningún rechazo reserva');
update public.lives set estado='preparando' where id='00000000-0000-0000-0000-000000002830';
set local role authenticated;
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002840',90)->>'codigo', 'LIVE_NO_ACTIVO', 'fuera del aire no');
reset role;
update public.lives set estado='en_vivo' where id='00000000-0000-0000-0000-000000002830';
update public.pujas set monto=200 where subasta_id='00000000-0000-0000-0000-000000002821';
set local role authenticated;
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002841',200)->>'codigo', 'PRECIO_NO_SUPERA_PUJA', 'precio igual a la puja no');
reset role;
update public.pujas set monto=180 where subasta_id='00000000-0000-0000-0000-000000002821';
update public.subastas set finaliza_en=now()-interval '1 second' where id='00000000-0000-0000-0000-000000002821';
set local role authenticated;
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002841',200)->>'codigo', 'SUBASTA_TERMINADA', 'subasta vencida no');
reset role;
update public.subastas set finaliza_en=now()+interval '30 seconds' where id='00000000-0000-0000-0000-000000002821';

-- Primer toque gana.
set local role authenticated;
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002841',200)->>'ok', 'true', 'reserva');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002803"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002841',200)->>'codigo', 'PRODUCTO_RESERVADO', 'el segundo pierde');
select is((select count(*)::int from public.live_reservas), 0, 'un tercero no ve la reserva');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002801"}';
select is((select count(*)::int from public.live_reservas), 1, 'el vendedor la ve');
select is(public.actualizar_precio_live('00000000-0000-0000-0000-000000002841',300)->>'codigo', 'PRODUCTO_RESERVADO', 'no edita el precio reservado');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002802"}';
select is((select count(*)::int from public.live_reservas), 1, 'el comprador la ve');
select throws_ok($$update public.live_reservas set vence_en=now()+interval '1 day'$$, '42501', null, 'sin update directo');

set local role anon;
set local request.jwt.claims='{}';
select results_eq($$select estado::text, comprador_nombre, vence_en is not null from public.live_productos where id='00000000-0000-0000-0000-000000002841'$$,
  $$values ('reservado'::text,'Usuario 2.'::text,true)$$, 'público: estado, nombre y plazo');
select throws_ok($$select * from public.live_reservas$$, '42501', null, 'anon no lee reservas');

reset role;
select ok((select vence_en between clock_timestamp()+interval '14 minutes' and clock_timestamp()+interval '15 minutes' and precio=200
  from public.live_reservas), 'precio fijado y 15 minutos');
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000002821'), 'pausada', 'subasta pausada');
select is((select estado::text from public.productos where id='00000000-0000-0000-0000-000000002811'), 'reservado', 'producto reservado');

-- Pausada: no puja, no cierra, no se extiende.
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002804"}';
select is(public.procesar_puja('00000000-0000-0000-0000-000000002821','00000000-0000-0000-0000-000000002804',300)->>'ok', 'false', 'no acepta pujas');
reset role;
select is((select count(*)::int from public.pujas where subasta_id='00000000-0000-0000-0000-000000002821'), 1, 'la puja no se guarda');
update public.subastas set finaliza_en=now()-interval '1 second' where id='00000000-0000-0000-0000-000000002821';
select is(public.finalizar_subastas_vencidas(), 0, 'el cierre no la toca');
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000002821'), 'pausada', 'sigue pausada');

-- Liberar devuelve el tiempo que quedaba.
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002803"}';
select is(public.liberar_reserva('00000000-0000-0000-0000-000000009999')->>'codigo', 'RESERVA_NO_ENCONTRADA', 'reserva ajena o inexistente');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002802"}';
select is(public.liberar_reserva((select id from public.live_reservas where estado='abierta'))->>'ok', 'true', 'libera');
reset role;
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000002821'), 'activa', 'subasta reanudada');
select ok((select s.finaliza_en - clock_timestamp() between r.tiempo_restante - interval '2 seconds' and r.tiempo_restante
  and r.tiempo_restante between interval '25 seconds' and interval '30 seconds'
  from public.subastas s join public.live_reservas r on r.subasta_id=s.id), 'con el tiempo que le quedaba, sin extensión');
select results_eq($$select p.estado::text, lp.estado::text, lp.comprador_nombre, lp.vence_en from public.productos p join public.live_productos lp on lp.producto_id=p.id where p.id='00000000-0000-0000-0000-000000002811'$$,
  $$values ('en_subasta'::text,'disponible'::text,null::text,null::timestamptz)$$, 'producto vuelve a la venta');

-- "Ya pagué" no detiene el reloj y bloquea liberar.
update public.lives set producto_mostrado_id='00000000-0000-0000-0000-000000002840' where id='00000000-0000-0000-0000-000000002830';
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002803"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002840',90)->>'ok', 'true', 'reserva sin subasta');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002801"}';
select is(public.reportar_pago_reserva((select id from public.live_reservas where estado='abierta'))->>'codigo', 'RESERVA_NO_ENCONTRADA', 'el vendedor no reporta el pago');
reset role;
create temporary table v as select vence_en from public.live_reservas where estado='abierta';
grant select on v to authenticated;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002803"}';
select is(public.reportar_pago_reserva((select id from public.live_reservas where estado='abierta'))->>'ok', 'true', 'ya pagué');
select is((select vence_en from public.live_reservas where estado='abierta'), (select vence_en from v), 'el reloj sigue');
select ok((select pago_reportado_en is not null from public.live_reservas where estado='abierta'), 'queda registrado');
select is(public.liberar_reserva((select id from public.live_reservas where estado='abierta'))->>'codigo', 'PAGO_YA_REPORTADO', 'no libera tras reportar');

-- Vencimiento por cron.
reset role;
update public.live_reservas set vence_en=clock_timestamp()-interval '1 second' where estado='abierta';
select is(public.vencer_reservas_live(), 1, 'vence una');
select is(public.vencer_reservas_live(), 0, 'idempotente');
select results_eq($$select p.estado::text, lp.estado::text from public.productos p join public.live_productos lp on lp.producto_id=p.id where p.id='00000000-0000-0000-0000-000000002810'$$,
  $$values ('borrador'::text,'disponible'::text)$$, 'vuelve a la venta');
select is((select count(*)::int from cron.job where jobname='vencer-reservas-live' and schedule='* * * * *'), 1, 'cron cada minuto');
set local role authenticated;
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002840',90)->>'codigo', 'RESERVA_VENCIDA_PREVIA', 'el vencido no reserva de nuevo');

-- Una vencida sin cron no bloquea al siguiente.
reset role;
update public.lives set producto_mostrado_id='00000000-0000-0000-0000-000000002841' where id='00000000-0000-0000-0000-000000002830';
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002802"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002841',200)->>'codigo', 'RESERVA_VENCIDA_PREVIA', 'quien liberó no reserva de nuevo');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002804"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002841',200)->>'ok', 'true', 'reserva otra persona');
reset role;
update public.live_reservas set vence_en=clock_timestamp()-interval '1 second' where estado='abierta';
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002803"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002841',200)->>'ok', 'true', 'reservar expira la vencida');
reset role;
select results_eq($$select comprador_id from public.live_reservas where subasta_id is not null and estado='vencida'$$,
  $$values ('00000000-0000-0000-0000-000000002804'::uuid)$$, 'la anterior queda vencida');
select results_eq($$select comprador_id from public.live_reservas where subasta_id is not null and estado='abierta'$$,
  $$values ('00000000-0000-0000-0000-000000002803'::uuid)$$, 'la nueva queda abierta');
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000002821'), 'pausada', 'pausada por la nueva');
update public.live_reservas set vence_en=clock_timestamp()-interval '1 second' where estado='abierta';
set local role authenticated;
select is(public.liberar_reserva((select id from public.live_reservas where estado='abierta'))->>'codigo', 'RESERVA_VENCIDA', 'liberar una vencida la vence');
select is((select estado::text from public.live_reservas where subasta_id is not null and comprador_id='00000000-0000-0000-0000-000000002803'), 'vencida', 'queda vencida');

-- El live finalizado no cancela reservas; no se subasta un producto reservado.
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002804"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002842',50)->>'ok', 'true', 'reserva el tercero');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002801"}';
select is(public.finalizar_live('00000000-0000-0000-0000-000000002830')->>'ok', 'true', 'finaliza el live');
select is((select count(*)::int from public.live_reservas where estado='abierta'), 1, 'la reserva sigue');
select throws_ok($$insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002812','00000000-0000-0000-0000-000000002801','activa',100,now(),now()+interval '1 hour')$$,
  '42501', null, 'no se abre subasta de un producto reservado');
select is(public.crear_live('Otro')->>'ok', 'true', 'nuevo live');
select is(public.agregar_producto_live((select id from public.lives where estado='preparando'),'00000000-0000-0000-0000-000000002812',50)->>'codigo',
  'PRODUCTO_NO_DISPONIBLE', 'un reservado no entra a otro live');

-- Subasta programada: se pausa y vuelve a programada con sus horarios, aunque el inicio pase en la pausa.
reset role;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
values ('00000000-0000-0000-0000-000000002813','00000000-0000-0000-0000-000000002801','otros','otros-otros','Producto 2813','buen_estado','en_subasta',100);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002823','00000000-0000-0000-0000-000000002813','00000000-0000-0000-0000-000000002801',
  'programada',100,now()+interval '1 hour',now()+interval '2 hours');
update public.lives set estado='en_vivo' where estado='preparando' and vendedor_id='00000000-0000-0000-0000-000000002801';
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en)
select '00000000-0000-0000-0000-000000002843', id, '00000000-0000-0000-0000-000000002813', 70, 1, now()
  from public.lives where estado='en_vivo' and vendedor_id='00000000-0000-0000-0000-000000002801';
update public.lives set producto_mostrado_id='00000000-0000-0000-0000-000000002843'
 where estado='en_vivo' and vendedor_id='00000000-0000-0000-0000-000000002801';
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002802"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002843',70)->>'ok', 'true', 'reserva con subasta programada');
reset role;
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000002823'), 'pausada', 'la programada se pausa');
set local role authenticated;
select public.liberar_reserva((select id from public.live_reservas where estado='abierta' and producto_id='00000000-0000-0000-0000-000000002813'));
reset role;
select results_eq($$select estado::text, inicia_en, finaliza_en from public.subastas where id='00000000-0000-0000-0000-000000002823'$$,
  $$values ('programada'::text, now()+interval '1 hour', now()+interval '2 hours')$$, 'vuelve a programada sin mover horarios');
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002803"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000002843',70)->>'ok', 'true', 'reserva otra persona');
reset role;
update public.subastas set inicia_en=now()-interval '1 minute' where id='00000000-0000-0000-0000-000000002823';
update public.live_reservas set vence_en=clock_timestamp()-interval '1 second' where estado='abierta' and producto_id='00000000-0000-0000-0000-000000002813';
select public.vencer_reservas_live();
select results_eq($$select estado::text, inicia_en, finaliza_en from public.subastas where id='00000000-0000-0000-0000-000000002823'$$,
  $$values ('programada'::text, now()-interval '1 minute', now()+interval '2 hours')$$, 'con el inicio pasado en la pausa, vuelve a programada');
select results_eq($$select p.estado::text, lp.estado::text from public.productos p join public.live_productos lp on lp.producto_id=p.id where p.id='00000000-0000-0000-0000-000000002813'$$,
  $$values ('en_subasta'::text,'disponible'::text)$$, 'el producto vuelve a la venta');
reset role;
select is((select count(*)::int from pg_publication_tables where pubname='supabase_realtime' and tablename='live_reservas'), 1, 'reservas en realtime');
select * from finish();
rollback;
