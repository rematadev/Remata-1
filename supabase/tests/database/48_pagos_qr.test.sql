-- Cobro con QR simulado: reservas de live y órdenes de subasta.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create temp table datos(k text primary key, v uuid);
grant select, insert, update on datos to authenticated, anon;
create function pg_temp.r(k text) returns uuid language sql as $$ select v from datos where datos.k = $1 $$;
create function pg_temp.g(k text, v uuid) returns void language sql
as $$ insert into datos values ($1, $2) on conflict (k) do update set v = excluded.v $$;

-- Producto p: su ítem de live es p+20.
create function pg_temp.reservar(n int, p int) returns void language plpgsql as $$
declare x jsonb;
begin
  perform pg_temp.como(n);
  x := public.reservar_producto_live(pg_temp.uid(p + 20), 100);
  if x->>'ok' <> 'true' then raise exception 'reservar %: %', p, x; end if;
  perform pg_temp.g('r' || p, (x->>'reserva_id')::uuid);
end $$;
create function pg_temp.qr(k text, reserva text) returns jsonb language plpgsql as $$
declare x jsonb := public.crear_pago_reserva(pg_temp.r(reserva));
begin
  if x->>'pago_id' is not null then perform pg_temp.g(k, (x->>'pago_id')::uuid); end if;
  return x;
end $$;
create function pg_temp.qr_orden(k text, orden text) returns jsonb language plpgsql as $$
declare x jsonb := public.crear_pago_orden(pg_temp.r(orden));
begin
  if x->>'pago_id' is not null then perform pg_temp.g(k, (x->>'pago_id')::uuid); end if;
  return x;
end $$;
create function pg_temp.simular(k text) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'estado') from public.simular_pago(pg_temp.r(k)) x $$;
create function pg_temp.soltar(reserva text) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'ok') from public.liberar_reserva(pg_temp.r(reserva)) x $$;
-- Como el aviso de la empresa: por referencia, sin sesión de por medio.
create function pg_temp.aviso(k text, monto numeric default null, moneda text default null, proveedor text default null)
returns text language sql security definer
as $$ select coalesce(x->>'codigo', x->>'estado') from public.pagos p,
  moderacion.acreditar_pago(coalesce($4, p.proveedor), p.referencia, coalesce($2, p.monto), coalesce($3, p.moneda)) x
  where p.id = pg_temp.r($1) $$;
create function pg_temp.pago(k text) returns text language sql security definer
as $$ select estado::text from public.pagos where id = pg_temp.r($1) $$;
create function pg_temp.reserva(k text) returns text language sql security definer
as $$ select estado::text from public.live_reservas where id = pg_temp.r($1) $$;
create function pg_temp.producto(p int) returns text language sql security definer
as $$ select estado::text from public.productos where id = pg_temp.uid(p) $$;
create function pg_temp.ordenes(p int) returns int language sql security definer
as $$ select count(*)::int from public.ordenes where producto_id = pg_temp.uid(p) $$;
create function pg_temp.subasta(p int) returns text language sql security definer
as $$ select estado::text from public.subastas where producto_id = pg_temp.uid(p) $$;
create function pg_temp.vencer(k text) returns void language sql security definer as $$
  update public.pagos set vence_en = clock_timestamp() - interval '1 second' where id = pg_temp.r($1);
  update public.live_reservas set vence_en = clock_timestamp() - interval '1 second'
   where id = (select live_reserva_id from public.pagos where id = pg_temp.r($1));
$$;

-- 4801 vendedor, 4802 a 4804 compradores, 4805 tercero, 4806 postor
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(4801,4806) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7480' || n, 'Nombre Apellido' from generate_series(4801,4806) n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
select pg_temp.uid(n),pg_temp.uid(4801),'otros','otros-otros','P' || n,'Descripción original.','buen_estado',
  (case when n in (4831,4832,4833) then 'en_subasta' else 'borrador' end)::public.estado_producto, 50
from generate_series(4821,4837) n;
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values (pg_temp.uid(4870),pg_temp.uid(4801),'Live','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en)
select pg_temp.uid(n+20),pg_temp.uid(4870),pg_temp.uid(n),100,n-4820,now() from generate_series(4821,4833) n;
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
select pg_temp.uid(n+50),pg_temp.uid(n),pg_temp.uid(4801),'activa',50,10,'BOB',now(),now() + interval '1 day'
from unnest(array[4831,4832,4833]) n;
-- Órdenes de subasta ya coordinadas (4834, 4835), una sin coordinar (4836) y una cancelada (4837).
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
select pg_temp.uid(n+50),pg_temp.uid(n),pg_temp.uid(4801),'finalizada',80,10,'BOB',now() - interval '2 days',now() - interval '1 day'
from generate_series(4834,4837) n;
insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
select pg_temp.uid(n+60),pg_temp.uid(n+50),pg_temp.uid(n),pg_temp.uid(4801),pg_temp.uid(4802),80,5.6,
  (case when n = 4836 then 'coordinando' else 'pago_pendiente' end)::public.estado_orden
from generate_series(4834,4837) n;
select pg_temp.g('o' || n, pg_temp.uid(n+60)) from generate_series(4834,4837) n;

-- Apagado por defecto: todo como antes.
select is((select proveedor from moderacion.pagos_config), null, 'nace sin proveedor');
set local role anon;
select is(public.pagos_activos(), false, 'apagado');
set local role authenticated;
select pg_temp.reservar(4802, 4821);
select is(pg_temp.qr('x','r4821')->>'codigo','PAGO_NO_DISPONIBLE','sin proveedor no hay QR de reserva');
select is(pg_temp.qr_orden('x','o4834')->>'codigo','PAGO_NO_DISPONIBLE','ni de orden');
select is(public.simular_pago(pg_temp.uid(4899))->>'codigo','PAGO_NO_DISPONIBLE','ni se puede simular');
select is(public.reportar_pago_reserva(pg_temp.r('r4821'))->>'ok','true','a mano: avisa que pagó');
select pg_temp.como(4801);
select is(public.confirmar_pago_reserva(pg_temp.r('r4821'))->>'ok','true','a mano: el vendedor confirma');
select is(pg_temp.producto(4821),'vendido','vendido');
select is(pg_temp.ordenes(4821),1,'con su orden');
select is((select count(*)::int from public.live_actividad where accion='producto_vendido'),1,'y la actividad');

-- Encendido.
reset role;
update moderacion.pagos_config set proveedor = 'simulado';
set local role authenticated;
select is(public.pagos_activos(), true, 'encendido');
select pg_temp.reservar(4802, 4822);
select is(public.reportar_pago_reserva(pg_temp.r('r4822'))->>'codigo','PAGO_AUTOMATICO','no se avisa a mano');
select pg_temp.como(4801);
select is(public.confirmar_pago_reserva(pg_temp.r('r4822'))->>'codigo','PAGO_AUTOMATICO','ni se confirma a mano');
select is(pg_temp.qr('x','r4822')->>'codigo','RESERVA_NO_ENCONTRADA','el vendedor no crea el QR');

-- Crear: idempotente y sin extender el plazo.
reset role;
update public.live_reservas set vence_en = now() + interval '1 minute' where id = pg_temp.r('r4822');
set local role authenticated;
select pg_temp.como(4802);
select is(pg_temp.qr('a','r4822')->>'estado','pendiente','crea el QR');
reset role;
select ok((select vence_en > now() + interval '14 minutes' from public.live_reservas where id = pg_temp.r('r4822')),
  'los 15 minutos corren desde que el QR está listo');
select is((select array[r.vence_en, lp.vence_en] from public.live_reservas r join public.live_productos lp on lp.id = r.live_producto_id
  where r.id = pg_temp.r('r4822')), (select array[vence_en, vence_en] from public.pagos where id = pg_temp.r('a')),
  'reserva, producto en vivo y QR vencen juntos');
update public.live_reservas set vence_en = now() + interval '2 minutes' where id = pg_temp.r('r4822');
create temp table antes as select vence_en from public.live_reservas where id = pg_temp.r('r4822');
set local role authenticated;
select is(pg_temp.qr('b','r4822')->>'pago_id', pg_temp.r('a')::text, 'repetir devuelve el mismo');
reset role;
select is((select vence_en from public.live_reservas where id = pg_temp.r('r4822')), (select vence_en from antes), 'repetir no extiende');
update public.pagos set estado = 'anulado' where id = pg_temp.r('a');
set local role authenticated;
select is(pg_temp.qr('a','r4822')->>'estado','pendiente','sin pendiente crea otro');
reset role;
select is((select vence_en from public.pagos where id = pg_temp.r('a')), (select vence_en from antes), 'con el plazo que quedaba');
select is((select vence_en from public.live_reservas where id = pg_temp.r('r4822')), (select vence_en from antes), 'tampoco extiende');
select is(moderacion.cerrar_reserva(pg_temp.r('r4822'),'vencida'), false, 'no se vence una reserva con plazo vigente');

-- Acreditar: tiene que coincidir todo.
select is(pg_temp.aviso('a', 99),'PAGO_NO_COINCIDE','otro monto');
select is(pg_temp.aviso('a', null, 'USD'),'PAGO_NO_COINCIDE','otra moneda');
select is(pg_temp.aviso('a', null, null, 'otro'),'PAGO_NO_COINCIDE','otro proveedor');
select is(moderacion.acreditar_pago('simulado','no-existe',100,'BOB')->>'codigo','PAGO_NO_ENCONTRADO','referencia desconocida');
select is(array[pg_temp.pago('a'), pg_temp.reserva('r4822')], array['pendiente','abierta'], 'nada cambió');
select is(pg_temp.aviso('a'),'pagado','acredita');
select is(pg_temp.aviso('a'),'pagado','repetido responde igual');
select is(array[pg_temp.pago('a'), pg_temp.reserva('r4822'), pg_temp.producto(4822)], array['pagado','pagada','vendido'], 'cierra la venta');
select is(pg_temp.ordenes(4822),1,'una sola orden');
select is((select estado::text || ':' || comision from public.ordenes where producto_id = pg_temp.uid(4822)),'pendiente_coordinacion:7.00','como al confirmar a mano: falta coordinar');
select is((select string_agg(tipo, ',' order by tipo) from public.live_avisos where reserva_id = pg_temp.r('r4822')),'compra,pago_qr','avisa una vez que pagó con QR');

-- Soltar y vencer.
set local role authenticated;
select pg_temp.reservar(4802, 4823);
select pg_temp.qr('c','r4823');
select is(pg_temp.soltar('r4823'),'true','suelta');
select is(pg_temp.pago('c'),'anulado','soltar anula el QR');
select is(pg_temp.qr('x','r4823')->>'codigo','RESERVA_CERRADA','sin QR nuevo');
select pg_temp.reservar(4802, 4824);
select pg_temp.qr('d','r4824');
select pg_temp.vencer('d');
select public.vencer_reservas_live();
select is(array[pg_temp.pago('d'), pg_temp.reserva('r4824')], array['vencido','vencida'], 'vencer vence el QR');

-- Pago tardío con el producto libre.
select is(pg_temp.simular('c'),'pagado','anulado y libre: se lo queda quien pagó');
select is(pg_temp.simular('d'),'pagado','vencido y libre: también');
select is(array[pg_temp.reserva('r4823'), pg_temp.reserva('r4824'), pg_temp.producto(4823), pg_temp.producto(4824)],
  array['pagada','pagada','vendido','vendido'], 'quedan vendidos');
select is(pg_temp.simular('d'),'pagado','repetido');
select is(pg_temp.ordenes(4824),1,'sin orden doble');
reset role;
select is((select estado::text || ':' || (comprador_nombre is not null) from public.live_productos where id = pg_temp.uid(4844)),
  'vendido:true','el ítem del live queda vendido con su comprador');
select is((select count(*)::int from public.live_avisos where reserva_id in (pg_temp.r('r4823'), pg_temp.r('r4824')) and tipo = 'pago_qr'),
  2,'el pago tardío que vende también avisa');

-- Ya vendido a otra persona.
set local role authenticated;
select pg_temp.reservar(4802, 4825);
select pg_temp.qr('e','r4825');
select pg_temp.soltar('r4825');
reset role;
update public.live_productos set salio_en = now() where id = pg_temp.uid(4845);
set local role authenticated;
select pg_temp.reservar(4803, 4825);
select pg_temp.como(4802);
select is(pg_temp.simular('e'),'a_devolver','con otra reserva abierta se devuelve');
select is(pg_temp.ordenes(4825),0,'sin orden');
select pg_temp.como(4803);
select pg_temp.qr('f','r4825');
select is(pg_temp.simular('f'),'pagado','quien tenía la reserva paga igual');
reset role;
-- Otro QR viejo de la misma reserva ya vendida (doble pago).
set local role authenticated;
select pg_temp.reservar(4802, 4826);
select pg_temp.qr('g','r4826');
select pg_temp.soltar('r4826');
reset role;
update public.live_productos set salio_en = now() where id = pg_temp.uid(4846);
set local role authenticated;
select pg_temp.reservar(4803, 4826);
select pg_temp.qr('h','r4826');
select pg_temp.simular('h');
select pg_temp.como(4802);
select is(pg_temp.simular('g'),'a_devolver','ya vendido a otra persona se devuelve');
reset role;
select is((select count(*)::int from public.live_avisos where reserva_id = pg_temp.r('r4826') and tipo = 'pago_qr'),
  1,'un pago que se devuelve no avisa una venta');
set local role authenticated;
select is(pg_temp.simular('g'),'a_devolver','repetido responde igual');
reset role;
select is((select r.estado::text from public.pagos p join public.live_reservas r on r.id = p.live_reserva_id
  where p.id = pg_temp.r('g')), 'liberada', 'su reserva sigue soltada');
set local role authenticated;
select is(pg_temp.ordenes(4826),1,'una sola orden');

-- Vendido por fuera o cuenta restringida: a devolver.
select pg_temp.reservar(4804, 4827);
select pg_temp.como(4804);
select pg_temp.qr('i','r4827');
select pg_temp.soltar('r4827');
select pg_temp.reservar(4804, 4828);
select pg_temp.qr('j','r4828');
select pg_temp.soltar('r4828');
reset role;
update public.productos set estado = 'vendido_externamente' where id = pg_temp.uid(4827);
select is(pg_temp.aviso('i'),'a_devolver','vendido por fuera');
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(4804), 'en_revision');
select is(pg_temp.aviso('j'),'a_devolver','cuenta restringida');
select is(pg_temp.producto(4828),'borrador','el producto queda libre');
delete from moderacion.cuentas where usuario_id = pg_temp.uid(4804);

-- Subasta que la reserva ya había reactivado.
set local role authenticated;
select pg_temp.como(4806);
select is(public.procesar_puja(pg_temp.uid(4881), pg_temp.uid(4806), 60)->>'ok','true','hay una puja');
select pg_temp.reservar(4802, 4831);
select pg_temp.qr('k','r4831');
select pg_temp.soltar('r4831');
select is(pg_temp.subasta(4831),'activa','la subasta volvió');
select is(pg_temp.simular('k'),'a_devolver','con pujas se devuelve');
select is(pg_temp.simular('k'),'a_devolver','repetido responde igual');
select is(array[pg_temp.subasta(4831), pg_temp.producto(4831), pg_temp.ordenes(4831)::text], array['activa','en_subasta','0'], 'la subasta sigue');
select pg_temp.como(4803);
select is(public.procesar_puja(pg_temp.uid(4881), pg_temp.uid(4803), 80)->>'ok','true','y se puede seguir pujando');
reset role;
select is((select count(*)::int from public.avisos_postores where subasta_id = pg_temp.uid(4881)),0,'sin avisar una cancelación');

-- De nuevo en subasta, pero nadie pujó: se lo queda quien pagó.
update public.productos set estado = 'en_subasta' where id = pg_temp.uid(4830);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
values (pg_temp.uid(4880),pg_temp.uid(4830),pg_temp.uid(4801),'activa',50,10,'BOB',now(),now() + interval '1 day');
set local role authenticated;
select pg_temp.reservar(4802, 4830);
select pg_temp.qr('k2','r4830');
select pg_temp.soltar('r4830');
select is(pg_temp.subasta(4830),'activa','la subasta volvió, sin pujas');
select is(pg_temp.simular('k2'),'pagado','sin pujas se lo queda quien pagó');
select is(array[pg_temp.subasta(4830), pg_temp.producto(4830)], array['cancelada','vendido'], 'se cancela la subasta');
reset role;

-- Subasta terminada con ganador, antes y después del cierre.
set local role authenticated;
select pg_temp.como(4806);
select public.procesar_puja(pg_temp.uid(4882), pg_temp.uid(4806), 60);
select public.procesar_puja(pg_temp.uid(4883), pg_temp.uid(4806), 60);
select pg_temp.reservar(4802, 4832);
select pg_temp.qr('l','r4832');
select pg_temp.soltar('r4832');
select pg_temp.reservar(4802, 4833);
select pg_temp.qr('m','r4833');
select pg_temp.soltar('r4833');
reset role;
update public.subastas set inicia_en = now() - interval '1 hour', finaliza_en = now() - interval '1 second'
 where id in (pg_temp.uid(4882), pg_temp.uid(4883));
select is(pg_temp.aviso('l'),'a_devolver','terminada con ganador sin cerrar');
select is(pg_temp.subasta(4832),'activa','no la toca');
select public.finalizar_subastas_vencidas(pg_temp.uid(4883));
select is(pg_temp.aviso('m'),'a_devolver','terminada con ganador y orden');
select is(array[pg_temp.subasta(4833), pg_temp.ordenes(4833)::text], array['finalizada','1'], 'la orden del ganador queda');

-- Orden de subasta.
set local role authenticated;
select pg_temp.como(4801);
select is(pg_temp.qr_orden('x','o4834')->>'codigo','ORDEN_NO_ENCONTRADA','solo quien compra');
select pg_temp.como(4802);
select is(pg_temp.qr_orden('s','o4836')->>'estado','pendiente','se paga sin haber elegido la entrega');
select is(pg_temp.qr_orden('n','o4834')->>'estado','pendiente','crea el QR de la orden');
select is(pg_temp.qr_orden('x','o4834')->>'pago_id', pg_temp.r('n')::text, 'idempotente');
select pg_temp.vencer('n');
select is(pg_temp.qr_orden('o','o4834')->>'estado','pendiente','vencido: se pide otro');
select isnt(pg_temp.r('o'), pg_temp.r('n'), 'es otro QR');
select is(pg_temp.pago('n'),'vencido','el anterior quedó vencido');
select is(pg_temp.simular('n'),'pagado','pago tardío con la orden sin pagar');
select is(pg_temp.pago('o'),'anulado','el otro QR se anula');
reset role;
select is((select estado::text from public.ordenes where id = pg_temp.r('o4834')),'pago_confirmado','orden pagada');
set local role authenticated;
select is(pg_temp.simular('o'),'a_devolver','segundo pago de la orden');
select is(pg_temp.simular('n'),'pagado','repetido');
select is(pg_temp.qr_orden('x','o4834')->>'codigo','ORDEN_NO_PAGABLE','ya pagada');
select pg_temp.qr_orden('p','o4835');
select pg_temp.vencer('p');
select public.vencer_reservas_live();
select is(pg_temp.pago('p'),'vencido','el cron vence los QR de órdenes');
select pg_temp.qr_orden('q','o4837');
reset role;
update public.ordenes set estado = 'cancelada' where id = pg_temp.r('o4837');
select is(pg_temp.aviso('q'),'a_devolver','orden cancelada');

-- Accesos.
set local role authenticated;
select pg_temp.como(4805);
select is((select count(*)::int from public.pagos),0,'un tercero no ve pagos');
select is(pg_temp.simular('a'),'PAGO_NO_ENCONTRADO','ni simula uno ajeno');
select pg_temp.como(4801);
select ok((select count(id) > 0 from public.pagos),'el vendedor ve sus cobros');
select throws_ok('select contenido_qr from public.pagos','42501',null,'sin el contenido del QR');
select throws_ok('select referencia from public.pagos','42501',null,'ni la referencia');
select is(pg_temp.simular('a'),'PAGO_NO_ENCONTRADO','el vendedor no simula');
select pg_temp.como(4802);
select ok((select count(id) > 0 from public.pagos),'quien compra ve sus pagos');
select throws_ok('insert into public.pagos default values','42501',null,'no inserta');
select throws_ok($$update public.pagos set estado='pagado'$$,'42501',null,'no actualiza');
select throws_ok('delete from public.pagos','42501',null,'no borra');
select throws_ok($$select moderacion.acreditar_pago('simulado','x',1,'BOB')$$,'42501',null,'no acredita');
select throws_ok('select moderacion.cerrar_venta_reserva(null)','42501',null,'no cierra ventas');
select throws_ok('select * from moderacion.pagos_config','42501',null,'no lee la configuración');
select throws_ok($$update moderacion.pagos_config set proveedor='simulado'$$,'42501',null,'ni la cambia');
select pg_temp.como(null);
select is(public.simular_pago(pg_temp.r('a'))->>'codigo','SIN_SESION','exige sesión');
set local role anon;
select throws_ok('select id from public.pagos','42501',null,'anon no lee');
select throws_ok('select public.crear_pago_reserva(null)','42501',null,'anon no crea');
select throws_ok('select public.crear_pago_orden(null)','42501',null,'anon no crea de orden');
select throws_ok('select public.simular_pago(null)','42501',null,'anon no simula');
set local role service_role;
select throws_ok($$select moderacion.acreditar_pago('simulado','x',1,'BOB')$$,'42501',null,'service_role tampoco');

select * from finish();
rollback;
