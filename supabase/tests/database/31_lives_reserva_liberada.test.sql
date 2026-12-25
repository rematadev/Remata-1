-- L17: nadie mantiene pausada una subasta liberando y volviendo a reservar. Nombres cortos en público.
begin;
select plan(8);
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, now() from generate_series(3101,3103) as n;
insert into public.usuarios(id, telefono, nombre_completo, nombre, apellido) values
  ('00000000-0000-0000-0000-000000003101','71003101','Vendedora Prueba',null,null),
  ('00000000-0000-0000-0000-000000003102','71003102','Juan Carlos Pérez Gómez','Juan Carlos','pérez Gómez'),
  ('00000000-0000-0000-0000-000000003103','71003103','Madonna',null,null);
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
select ('00000000-0000-0000-0000-00000000' || n)::uuid,'00000000-0000-0000-0000-000000003101','otros','otros-otros','Producto','buen_estado','en_subasta',100
  from generate_series(3111,3112) as n;
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en) values
  ('00000000-0000-0000-0000-000000003121','00000000-0000-0000-0000-000000003111','00000000-0000-0000-0000-000000003101','activa',100,now()-interval '1 hour',now()+interval '1 hour'),
  ('00000000-0000-0000-0000-000000003122','00000000-0000-0000-0000-000000003112','00000000-0000-0000-0000-000000003101','activa',100,now()-interval '1 hour',now()+interval '1 hour');
insert into public.lives(id,vendedor_id,titulo,estado) values ('00000000-0000-0000-0000-000000003130','00000000-0000-0000-0000-000000003101','Live','en_vivo');
-- Ya se mostraron antes de los casos de reserva.
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en) values
  ('00000000-0000-0000-0000-000000003141','00000000-0000-0000-0000-000000003130','00000000-0000-0000-0000-000000003111',150,2,now()),
  ('00000000-0000-0000-0000-000000003142','00000000-0000-0000-0000-000000003130','00000000-0000-0000-0000-000000003112',150,2,now());
update public.lives set producto_mostrado_id='00000000-0000-0000-0000-000000003141' where id='00000000-0000-0000-0000-000000003130';

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003102"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000003141',150)->>'ok', 'true', 'primera reserva');
select is((select comprador_nombre from public.live_productos where id='00000000-0000-0000-0000-000000003141'), 'Juan P.', 'nombre e inicial del apellido');
select public.liberar_reserva((select id from public.live_reservas where estado='abierta'));
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000003141',150)->>'codigo', 'RESERVA_VENCIDA_PREVIA', 'quien liberó no vuelve a reservar');
reset role;
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000003121'), 'activa', 'la subasta sigue activa');
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003103"}';
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000003141',150)->>'ok', 'true', 'otra persona sí puede');
select is((select comprador_nombre from public.live_productos where id='00000000-0000-0000-0000-000000003141'), 'Madonna', 'sin apellido queda el nombre');

-- La subasta se cerró con ganador durante el live: el aviso no habla de una reserva.
reset role;
update public.subastas set estado='finalizada', ganador_id='00000000-0000-0000-0000-000000003103' where id='00000000-0000-0000-0000-000000003122';
update public.productos set estado='reservado' where id='00000000-0000-0000-0000-000000003112';
set local role authenticated;
select is(public.reservar_producto_live('00000000-0000-0000-0000-000000003142',150)->>'codigo', 'SUBASTA_TERMINADA', 'subasta con ganador');
reset role;
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='moderacion' and p.proname='nombre_corto' and not has_function_privilege('authenticated',p.oid,'execute')), 1, 'nombre_corto es interna');
select * from finish();
rollback;
