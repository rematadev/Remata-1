-- Avisos de compra, pago y cancelación para el vendedor y quienes moderan el live.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create temp table datos(k text primary key, v uuid);
grant select, insert on datos to authenticated;
create function pg_temp.r(k text) returns uuid language sql as $$ select v from datos where datos.k = $1 $$;
create function pg_temp.avisos() returns text language sql
as $$ select coalesce(string_agg(tipo || ':' || titulo, ',' order by created_at), '') from public.live_avisos where live_id = pg_temp.uid(4430) $$;

-- 4401 vendedor, 4402 modera solo el chat, 4403 comprador, 4404 modera otro live, 4405 otro vendedor, 4406 moderador quitado
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(4401,4406) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7440' || n, 'Nombre Apellido' || n from generate_series(4401,4406) n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
select pg_temp.uid(n),pg_temp.uid(4401),'otros','otros-otros','Producto ' || n,'Descripción original.','buen_estado','borrador',50
from generate_series(4421,4423) n;
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values
  (pg_temp.uid(4430),pg_temp.uid(4401),'Live','en_vivo',now()),
  (pg_temp.uid(4431),pg_temp.uid(4405),'Otro','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en)
select pg_temp.uid(n+20),pg_temp.uid(4430),pg_temp.uid(n),100,n-4420,now() from generate_series(4421,4423) n;
insert into public.live_moderadores(live_id,usuario_id,puede_chat,puede_productos,puede_vendido,quitado_en) values
  (pg_temp.uid(4430),pg_temp.uid(4402),true,false,false,null),
  (pg_temp.uid(4430),pg_temp.uid(4406),true,true,true,now()),
  (pg_temp.uid(4431),pg_temp.uid(4404),true,true,true,null);

set local role authenticated;
select pg_temp.como(4403);
insert into datos select 'r' || n, (public.reservar_producto_live(pg_temp.uid(4440+n),100)->>'reserva_id')::uuid from generate_series(1,3) n;
select pg_temp.como(4402);
select is(pg_temp.avisos(),'compra:Producto 4421,compra:Producto 4422,compra:Producto 4423','quien modera el chat se entera de cada compra');
select is((select distinct comprador_nombre || ' ' || precio || ' ' || moneda from public.live_avisos where live_id = pg_temp.uid(4430)),
  'Nombre A. 100.00 BOB','ve nombre corto y precio');

select pg_temp.como(4403);
select is(public.reportar_pago_reserva(pg_temp.r('r1'))->>'ok','true','avisa que pagó');
select is(public.reportar_pago_reserva(pg_temp.r('r1'))->>'ok','true','y lo repite');
select is(public.liberar_reserva(pg_temp.r('r2'))->>'ok','true','ya no quiere otro');
select is(public.liberar_reserva(pg_temp.r('r1'))->>'codigo','PAGO_YA_REPORTADO','el pagado no se cancela');
select is(pg_temp.avisos(),'','quien compra no lee los avisos');

select pg_temp.como(4401);
select is(pg_temp.avisos(),'compra:Producto 4421,compra:Producto 4422,compra:Producto 4423,pago:Producto 4421,cancelacion:Producto 4422',
  'el vendedor recibe un solo aviso por cada paso');
select is(public.confirmar_pago_reserva(pg_temp.r('r1'))->>'ok','true','el vendedor confirma la venta');
select is((select string_agg(tipo, ',' order by created_at) from public.live_avisos where reserva_id = pg_temp.r('r1')),'compra,pago,venta','confirmar avisa que la compra quedó resuelta');

select pg_temp.como(4404);
select is(pg_temp.avisos(),'','quien modera otro live no los ve');
select pg_temp.como(4406);
select is(pg_temp.avisos(),'','quien fue quitado no los ve');
select pg_temp.como(4405);
select is(pg_temp.avisos(),'','otro vendedor no los ve');
select pg_temp.como(4401);
select throws_ok($$insert into public.live_avisos(live_id,vendedor_id,reserva_id,tipo,titulo,precio,moneda)
  values (pg_temp.uid(4430),pg_temp.uid(4401),pg_temp.r('r3'),'pago','Falso',1,'BOB')$$,'42501',null,'nadie escribe un aviso a mano');

reset role;
update public.live_reservas set vence_en = now() - interval '1 minute' where id = pg_temp.r('r3');
select public.vencer_reservas_live();
select is((select count(*) from public.live_avisos where live_id = pg_temp.uid(4430)),6::bigint,'vencer el plazo no se avisa como cancelación');
update public.lives set estado = 'finalizado', finalizado_en = now() where id = pg_temp.uid(4430);
set local role authenticated;
select pg_temp.como(4402);
select is(pg_temp.avisos(),'','al terminar el live quien modera deja de verlos');
select pg_temp.como(4401);
select isnt(pg_temp.avisos(),'','el vendedor los conserva');
reset role;
set local role anon;
select throws_ok($$select 1 from public.live_avisos$$,'42501',null,'sin sesión no se leen');
reset role;

select * from finish();
rollback;
