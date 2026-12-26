-- Editar un producto del live sin descripción: vale para el vendedor y para quien modera productos.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims',
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)), true) $$;
create function pg_temp.editar(n int, texto text) returns jsonb language sql
as $$ select public.editar_producto_live(pg_temp.uid(n), 80, texto) $$;

-- 4501 vendedor, 4502 modera productos; 4521 cargado en el live, 4522 publicado en Remata
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(4501,4502) n;
insert into public.usuarios(id, telefono, nombre_completo) select pg_temp.uid(n), '7450' || n, 'Nombre Apellido' from generate_series(4501,4502) n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base) values
  (pg_temp.uid(4521),pg_temp.uid(4501),'otros','otros-otros','Producto','Descripción original.','buen_estado','borrador',50),
  (pg_temp.uid(4522),pg_temp.uid(4501),'otros','otros-otros','Publicado','Descripción original.','buen_estado','activo_precio_fijo',50);
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values (pg_temp.uid(4530),pg_temp.uid(4501),'Live','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden) values
  (pg_temp.uid(4541),pg_temp.uid(4530),pg_temp.uid(4521),60,1), (pg_temp.uid(4542),pg_temp.uid(4530),pg_temp.uid(4522),60,2);
insert into public.live_moderadores(live_id,usuario_id,puede_chat,puede_productos,puede_vendido) values
  (pg_temp.uid(4530),pg_temp.uid(4502),false,true,false);

set local role authenticated;
select pg_temp.como(4502);
select is(pg_temp.editar(4541,'corta')->>'codigo','DESCRIPCION_INVALIDA','si se escribe, conserva el mínimo');
select is(pg_temp.editar(4541,repeat('x',2001))->>'codigo','DESCRIPCION_INVALIDA','y el máximo');
select is(pg_temp.editar(4541,'   ')->>'ok','true','quien modera la deja vacía');
select pg_temp.como(4501);
select is((select descripcion from public.productos where id=pg_temp.uid(4521)),'','queda vacía');
select is(pg_temp.editar(4541,'Vuelve a tener texto.')->>'ok','true','el vendedor la escribe');
select is(pg_temp.editar(4541,null)->>'ok','true','y la borra');
select is(pg_temp.editar(4542,'')->>'codigo','DESCRIPCION_INVALIDA','lo publicado en Remata no se queda sin descripción');
select is((select precio from public.live_productos where id=pg_temp.uid(4542)),60::numeric,'ni cambia el precio al rechazarlo');

select * from finish();
rollback;
