-- El moderador con permiso de Productos elige qué sale en pantalla; los demás no.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.mostrar(l int, i int) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'ok') from public.mostrar_producto_live(pg_temp.uid(l), pg_temp.uid(i)) x $$;
create function pg_temp.pasar(l int, i int) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'live_producto_id', 'ninguno') from public.pasar_siguiente_live(pg_temp.uid(l), pg_temp.uid(i)) x $$;

-- 4201 vendedor, 4202 productos, 4203 chat y vendido, 4204 comprador, 4205 productos en otro live, 4206 otro vendedor
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(4201,4206) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7420' || n, 'Nombre Apellido' || n from generate_series(4201,4206) n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
select pg_temp.uid(n),pg_temp.uid(4201),'otros','otros-otros','Producto ' || n,'Descripción original.','buen_estado','borrador',50
from generate_series(4221,4224) n;
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values
  (pg_temp.uid(4230),pg_temp.uid(4201),'Live','en_vivo',now()),
  (pg_temp.uid(4231),pg_temp.uid(4206),'Otro','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden)
select pg_temp.uid(n+20),pg_temp.uid(4230),pg_temp.uid(n),100,n-4220 from generate_series(4221,4224) n;
insert into public.live_moderadores(live_id,usuario_id,puede_chat,puede_productos,puede_vendido) values
  (pg_temp.uid(4230),pg_temp.uid(4202),false,true,false),
  (pg_temp.uid(4230),pg_temp.uid(4203),true,false,true),
  (pg_temp.uid(4231),pg_temp.uid(4205),false,true,false);

set local role authenticated;
select pg_temp.como(4203);
select is(pg_temp.mostrar(4230,4241),'LIVE_NO_ENCONTRADO','chat y vendido no eligen el producto');
select is(pg_temp.pasar(4230,null),'LIVE_NO_ENCONTRADO','chat y vendido no pasan el producto');
select pg_temp.como(4205);
select is(pg_temp.mostrar(4230,4241),'LIVE_NO_ENCONTRADO','el permiso de otro live no sirve en este');
select pg_temp.como(4204);
select is(pg_temp.pasar(4230,null),'LIVE_NO_ENCONTRADO','el comprador no pasa el producto');
select pg_temp.como(null);
select is(pg_temp.mostrar(4230,4241),'SIN_SESION','sin sesión no se elige');

select pg_temp.como(4202);
select is(pg_temp.pasar(4230,null),pg_temp.uid(4241)::text,'productos pasa al primero');
select is(pg_temp.pasar(4230,4241),pg_temp.uid(4242)::text,'y al siguiente');
select is(pg_temp.pasar(4230,4241),pg_temp.uid(4242)::text,'un toque atrasado no saltea ninguno');
select is(pg_temp.mostrar(4230,4244),'true','elige uno de la lista');
select is((select producto_mostrado_id from public.lives where id=pg_temp.uid(4230)),pg_temp.uid(4244),'queda en pantalla');
select isnt((select salio_en from public.live_productos where id=pg_temp.uid(4244)),null,'y ya se puede comprar');
select is(pg_temp.mostrar(4230,4241),'true','vuelve a mostrar uno que ya salió');
select is(public.quitar_producto_live(pg_temp.uid(4241))->>'codigo','MODERADOR_NO_PUEDE_MOSTRAR','no quita el que está en pantalla');

select pg_temp.como(4204);
select is(public.reservar_producto_live(pg_temp.uid(4244),100)->>'ok','true','se vende el que mostró el moderador');
select pg_temp.como(4202);
select is(pg_temp.mostrar(4230,4244),'PRODUCTO_RESERVADO','no muestra uno reservado');

reset role;
select ok(exists(select from public.live_actividad where live_id=pg_temp.uid(4230) and actor_id=pg_temp.uid(4202)
  and accion='producto_mostrado'),'queda anotado quién lo mostró');
update public.live_moderadores set puede_productos=false, puede_chat=true where usuario_id=pg_temp.uid(4202);
set local role authenticated;
select pg_temp.como(4202);
select is(pg_temp.mostrar(4230,4242),'LIVE_NO_ENCONTRADO','al perder el permiso deja de elegir');
select is(pg_temp.pasar(4230,4241),'LIVE_NO_ENCONTRADO','y de pasar');
select pg_temp.como(4201);
select is(pg_temp.mostrar(4230,4242),'true','el vendedor sigue eligiendo');

select * from finish();
rollback;
