-- Un borrador lo ve su dueño. Otros, solo si está en un live al aire, si ya tuvo subasta o si lo reservaron.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.ve(n int) returns boolean language sql
as $$ select exists (select from public.productos where id = pg_temp.uid(n)) $$;

insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(4001, 4004) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7400' || n, 'Nombre ' || n from generate_series(4001, 4004) n;
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, descripcion, condicion, estado, precio_base)
select pg_temp.uid(n), pg_temp.uid(4001), 'otros', 'otros-otros', 'Producto ' || n, 'Descripción original.', 'buen_estado',
  (case when n = 4024 then 'activo_precio_fijo' else 'borrador' end)::public.estado_producto, 50
from generate_series(4021, 4026) n;
-- 4025: la subasta terminó sin ganador y el producto volvió a borrador.
insert into public.subastas(id, producto_id, vendedor_id, precio_actual, incremento_minimo, estado, inicia_en, finaliza_en)
values (pg_temp.uid(4045), pg_temp.uid(4025), pg_temp.uid(4001), 50, 10, 'finalizada', now() - interval '2 days', now() - interval '1 day');
insert into public.lives(id, vendedor_id, titulo) values (pg_temp.uid(4030), pg_temp.uid(4001), 'Live');

set local role authenticated;
select pg_temp.como(4001);
select public.agregar_producto_live(pg_temp.uid(4030), pg_temp.uid(n), 50) from generate_series(4021, 4023) n;
select ok(pg_temp.ve(4026), 'el dueño ve su borrador');
select lives_ok($$ update public.productos set titulo = 'Editado' where id = pg_temp.uid(4026) $$, 'el dueño edita su borrador');
select is((select titulo from public.productos where id = pg_temp.uid(4026)), 'Editado', 'la edición quedó');

select pg_temp.como(4002);
select ok(not pg_temp.ve(4026), 'otra persona no ve el borrador');
select ok(not pg_temp.ve(4021), 'tampoco si el live está en preparación');
select ok(pg_temp.ve(4024), 'lo publicado se sigue viendo');
select ok(pg_temp.ve(4025), 'la subasta terminada sin ganador conserva su producto');
select ok(not exists (select from public.productos where titulo = 'Editado'), 'no se encuentra buscando por título');
set local role anon;
select pg_temp.como(null);
select ok(not pg_temp.ve(4026), 'sin cuenta no se ve el borrador');
select ok(pg_temp.ve(4024), 'sin cuenta se ve lo publicado');

set local role authenticated;
select pg_temp.como(4001);
select public.iniciar_live(pg_temp.uid(4030));
select pg_temp.como(4002);
select ok(pg_temp.ve(4021) and pg_temp.ve(4022), 'al aire se ven el producto en pantalla y los próximos');
select ok(not pg_temp.ve(4026), 'el live no abre los borradores que no están en su lista');
set local role anon;
select pg_temp.como(null);
select ok(pg_temp.ve(4021), 'sin cuenta se ve el producto del live al aire');

set local role authenticated;
select pg_temp.como(4001);
select public.quitar_producto_live((select id from public.live_productos where producto_id = pg_temp.uid(4022)));
select pg_temp.como(4002);
select ok(not pg_temp.ve(4022), 'quitado de la lista vuelve a ser privado');

select pg_temp.como(4003);
select is(public.reservar_producto_live((select id from public.live_productos where producto_id = pg_temp.uid(4021)), 50)->>'ok', 'true', 'reserva el producto');
select public.liberar_reserva((select id from public.live_reservas where producto_id = pg_temp.uid(4021)));
select pg_temp.como(4001);
select public.finalizar_live(pg_temp.uid(4030));
reset role;
select is((select estado::text from public.productos where id = pg_temp.uid(4021)), 'borrador', 'sin venta vuelve a borrador');
set local role authenticated;
select pg_temp.como(4002);
select ok(not pg_temp.ve(4021) and not pg_temp.ve(4023), 'terminado el live, lo no vendido vuelve a ser privado');
select pg_temp.como(4003);
select ok(pg_temp.ve(4021), 'quien lo reservó lo sigue viendo en su historial');
select ok(not pg_temp.ve(4023), 'pero no ve los demás');

reset role;
select ok(not has_function_privilege('service_role', 'moderacion.borrador_visible(uuid)', 'execute')
  and not has_schema_privilege('anon', 'moderacion', 'usage'), 'la función interna no se llama desde afuera');
select * from finish();
rollback;
