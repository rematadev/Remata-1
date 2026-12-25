-- Marcar vendido por un moderador: solo con permiso vigente, solo en su live, y la venta es del vendedor.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create temp table datos(k text primary key, v uuid);
grant select, insert on datos to authenticated, anon;
create function pg_temp.r(k text) returns uuid language sql as $$ select v from datos where datos.k = $1 $$;
create function pg_temp.confirmar(k text) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'ok') from public.confirmar_pago_reserva(pg_temp.r(k)) x $$;
create function pg_temp.pagos(l int) returns jsonb language sql
as $$ select public.listar_pagos_moderacion_live(pg_temp.uid(l)) $$;

-- 4101 vendedor, 4102 con vendido, 4103 chat y productos, 4104 comprador, 4105 modera otro live, 4106 ajeno, 4107 otro vendedor, 4108 segundo comprador (el límite es 3 reservas por persona)
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(4101,4108) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7410' || n, 'Nombre Apellido' || n from generate_series(4101,4108) n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
select pg_temp.uid(n),pg_temp.uid(4101),'otros','otros-otros','Producto ' || n,'Descripción original.','buen_estado','borrador',50
from generate_series(4121,4126) n;
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values
  (pg_temp.uid(4130),pg_temp.uid(4101),'Live','en_vivo',now()),
  (pg_temp.uid(4131),pg_temp.uid(4107),'Otro','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en)
select pg_temp.uid(n+20),pg_temp.uid(4130),pg_temp.uid(n),100,n-4120,now() from generate_series(4121,4126) n;
insert into public.live_moderadores(live_id,usuario_id,puede_chat,puede_productos,puede_vendido) values
  (pg_temp.uid(4130),pg_temp.uid(4102),false,false,true),
  (pg_temp.uid(4130),pg_temp.uid(4103),true,true,false),
  (pg_temp.uid(4131),pg_temp.uid(4105),false,false,true);

set local role authenticated;
select pg_temp.como(4104);
insert into datos select 'r' || n, (public.reservar_producto_live(pg_temp.uid(4140+n),100)->>'reserva_id')::uuid from generate_series(1,3) n;
select pg_temp.como(4108);
insert into datos select 'r' || n, (public.reservar_producto_live(pg_temp.uid(4140+n),100)->>'reserva_id')::uuid from generate_series(4,6) n;
select pg_temp.como(4104);
select is((select count(v) from datos), 6::bigint, 'dos compradores reservaron los seis productos');
select is(public.reportar_pago_reserva(pg_temp.r('r2'))->>'ok','true','avisó que pagó uno');

-- Quién no puede
select is(pg_temp.confirmar('r1'),'RESERVA_NO_ENCONTRADA','el comprador no confirma su propio pago');
select is(pg_temp.pagos(4130)->>'codigo','LIVE_NO_ENCONTRADO','el comprador no ve la lista de pagos');
select pg_temp.como(4103);
select is(pg_temp.confirmar('r1'),'RESERVA_NO_ENCONTRADA','chat y productos no alcanzan para confirmar');
select is(pg_temp.pagos(4130)->>'codigo','LIVE_NO_ENCONTRADO','chat y productos no ven los pagos');
select pg_temp.como(4105);
select is(pg_temp.confirmar('r1'),'RESERVA_NO_ENCONTRADA','el permiso de otro live no sirve en este');
select is(pg_temp.pagos(4130)->>'codigo','LIVE_NO_ENCONTRADO','el permiso de otro live no muestra estos pagos');
select pg_temp.como(4106);
select is(pg_temp.confirmar('r1'),'RESERVA_NO_ENCONTRADA','un ajeno no confirma');
select pg_temp.como(null);
select is(pg_temp.confirmar('r1'),'SIN_SESION','sin sesión no confirma');
select is(pg_temp.pagos(4130)->>'codigo','SIN_SESION','sin sesión no lista');
set local role anon;
select throws_ok($$select public.listar_pagos_moderacion_live(null)$$,'42501',null,'anon no puede llamar la lista');
set local role authenticated;

-- Lo que ve quien tiene el permiso
select pg_temp.como(4102);
select is(jsonb_array_length(pg_temp.pagos(4130)->'pagos'),6,'ve las reservas abiertas');
select is(pg_temp.pagos(4130)->'pagos'->0->>'reserva_id',pg_temp.r('r2')::text,'primero quien avisó que pagó');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.pagos(4130)->'pagos'->0) k),
  array['comprador_nombre','foto','live_producto_id','moneda','pago_reportado_en','precio','reserva_id','titulo','vence_en','vendido'],
  'solo los datos mínimos del cobro');
select ok(pg_temp.pagos(4130)::text not like '%' || pg_temp.uid(4104) || '%' and pg_temp.pagos(4130)::text not like '%74104104%',
  'ni el id ni el teléfono del comprador');
select is((select count(*) from public.live_reservas),0::bigint,'la tabla de reservas sigue cerrada');

-- Confirmar
select is(public.confirmar_pago_reserva(pg_temp.r('r2')),'{"ok":true}'::jsonb,'confirma y no recibe el id de la orden');
select is(pg_temp.confirmar('r2'),'RESERVA_CERRADA','no se confirma dos veces');
select is((select count(*) from public.ordenes),0::bigint,'el moderador no ve la orden');
select is((select x->>'vendido' from jsonb_array_elements(pg_temp.pagos(4130)->'pagos') x where x->>'reserva_id'=pg_temp.r('r2')::text),
  'true','el vendido queda marcado en su lista');
select is(public.liberar_reserva(pg_temp.r('r1'))->>'codigo','RESERVA_NO_ENCONTRADA','no puede liberar la reserva de otro');
select is(public.reportar_pago_reserva(pg_temp.r('r1'))->>'codigo','RESERVA_NO_ENCONTRADA','no puede avisar un pago ajeno');
reset role;
select results_eq($$select vendedor_id, comprador_id, monto, comision, live_reserva_id from public.ordenes where producto_id=pg_temp.uid(4122)$$,
  $$select pg_temp.uid(4101), pg_temp.uid(4104), 100::numeric(12,2), public.calcular_comision(100)::numeric(12,2), pg_temp.r('r2')$$,
  'una sola orden, a nombre del vendedor y con la comisión de siempre');
select is((select estado::text from public.live_productos where id=pg_temp.uid(4142)),'vendido','el producto del live queda vendido');
select is((select estado::text from public.productos where id=pg_temp.uid(4122)),'vendido','la publicación queda vendida');
select results_eq($$select actor_id, live_producto_id from public.live_actividad where live_id=pg_temp.uid(4130) and accion='producto_vendido'$$,
  $$select pg_temp.uid(4102), pg_temp.uid(4142)$$,'queda registrado quién lo marcó');

-- El vendedor sigue igual
set local role authenticated;
select pg_temp.como(4101);
select ok(public.confirmar_pago_reserva(pg_temp.r('r1')) ? 'orden_id','el vendedor confirma y recibe la orden');
select is((select count(*) from public.live_actividad where accion='producto_vendido' and actor_id=pg_temp.uid(4101)),1::bigint,'también queda registrado el vendedor');

-- Reserva vencida
reset role;
update public.live_reservas set created_at=now()-interval '20 minutes', vence_en=clock_timestamp()-interval '1 second' where id=pg_temp.r('r3');
set local role authenticated;
select pg_temp.como(4102);
select ok(pg_temp.pagos(4130)::text not like '%' || pg_temp.r('r3') || '%','la vencida no aparece para confirmar');
select is(pg_temp.confirmar('r3'),'RESERVA_VENCIDA','una reserva vencida no se confirma');
reset role;
select is((select estado::text from public.live_productos where id=pg_temp.uid(4143)),'disponible','y el producto vuelve a estar disponible');

-- Un moderador que además es el comprador (no debería existir) tampoco confirma
insert into public.live_moderadores(live_id,usuario_id,puede_chat,puede_productos,puede_vendido) values (pg_temp.uid(4130),pg_temp.uid(4108),false,false,true);
set local role authenticated;
select pg_temp.como(4108);
select is(pg_temp.confirmar('r4'),'RESERVA_NO_ENCONTRADA','nadie confirma su propia compra, ni con el permiso');

-- Perder el permiso
select pg_temp.como(4101);
select is(public.cambiar_permisos_moderador_live(pg_temp.uid(4130),pg_temp.uid(4102),true,false,false)->>'ok','true','el vendedor le saca vendido');
select pg_temp.como(4102);
select is(pg_temp.confirmar('r4'),'RESERVA_NO_ENCONTRADA','sin el permiso ya no confirma');
select is(pg_temp.pagos(4130)->>'codigo','LIVE_NO_ENCONTRADO','ni ve los pagos');
select pg_temp.como(4101);
select public.cambiar_permisos_moderador_live(pg_temp.uid(4130),pg_temp.uid(4102),false,false,true);
select public.quitar_moderador_live(pg_temp.uid(4130),pg_temp.uid(4102));
select pg_temp.como(4102);
select is(pg_temp.confirmar('r4'),'RESERVA_NO_ENCONTRADA','quitado no confirma');
reset role;
update public.live_moderadores set quitado_en=null where usuario_id=pg_temp.uid(4102);
insert into moderacion.cuentas(usuario_id,estado) values (pg_temp.uid(4102),'baneada');
set local role authenticated;
select is(pg_temp.confirmar('r4'),'CUENTA_RESTRINGIDA','una cuenta suspendida no confirma');
reset role;
delete from moderacion.cuentas where usuario_id=pg_temp.uid(4102);

-- Al terminar el live, solo el vendedor
set local role authenticated;
select is(jsonb_array_length(pg_temp.pagos(4130)->'pagos'),5,'con el permiso de vuelta ve abiertas y vendidas');
select pg_temp.como(4101);
select is(public.finalizar_live(pg_temp.uid(4130))->>'ok','true','termina el live');
select pg_temp.como(4102);
select is(pg_temp.confirmar('r4'),'RESERVA_NO_ENCONTRADA','terminado el live, el moderador no confirma');
select pg_temp.como(4101);
select is(pg_temp.confirmar('r4'),'true','el vendedor puede confirmar después del live');

select * from finish();
rollback;
