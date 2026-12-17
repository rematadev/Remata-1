begin;
select plan(11);
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000001901', 'seller19@test.local'),
  ('00000000-0000-0000-0000-000000001902', 'buyer19@test.local');
insert into public.usuarios(id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-000000001901', '71001901', 'Seller Test'),
  ('00000000-0000-0000-0000-000000001902', '71001902', 'Buyer Test');
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
values ('00000000-0000-0000-0000-000000001903', '00000000-0000-0000-0000-000000001901', 'otros', 'otros-otros', 'Producto prueba', 'buen_estado', 'en_subasta', 100);
insert into public.subastas(id, producto_id, vendedor_id, estado, precio_actual, inicia_en, finaliza_en)
values ('00000000-0000-0000-0000-000000001904', '00000000-0000-0000-0000-000000001903', '00000000-0000-0000-0000-000000001901', 'activa', 120, now(), now() + interval '1 hour');
insert into public.pujas(subasta_id, comprador_id, monto)
values ('00000000-0000-0000-0000-000000001904', '00000000-0000-0000-0000-000000001902', 120);

create temporary view visibles with (security_invoker = true) as
  select (select count(*)::int from public.subastas where id = '00000000-0000-0000-0000-000000001904') as subastas,
         (select count(*)::int from public.productos where id = '00000000-0000-0000-0000-000000001903') as productos,
         (select count(*)::int from public.pujas where subasta_id = '00000000-0000-0000-0000-000000001904') as pujas;
grant select on visibles to anon, authenticated;
set local role anon;
select is(subastas + productos + pujas, 3, 'normal listing visible') from visibles;
reset role;
insert into moderacion.cuentas(usuario_id, estado) values ('00000000-0000-0000-0000-000000001901', 'en_revision');
set local role anon;
select is(subastas, 0, 'anonymous auction hidden') from visibles;
select is(productos, 0, 'anonymous product hidden') from visibles;
select is(pujas, 0, 'anonymous bids hidden') from visibles;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001902"}';
select is(subastas + productos + pujas, 0, 'hidden from bidder') from visibles;
reset role;
update moderacion.cuentas set estado = 'baneada' where usuario_id = '00000000-0000-0000-0000-000000001901';
set local role anon;
select is(subastas + productos + pujas, 0, 'banned seller remains hidden') from visibles;
reset role;
select is(subastas + productos + pujas, 3, 'records preserved') from visibles;
delete from moderacion.cuentas where usuario_id='00000000-0000-0000-0000-000000001901';
set local role anon;
select is(subastas + productos + pujas, 0, 'reactivation never republishes a paused auction') from visibles;
reset role;
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000001904'),'cancelada','paused timer cannot close');
select is(subastas + productos + pujas, 3, 'reactivation preserves records') from visibles;
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
values ('00000000-0000-0000-0000-000000001905', '00000000-0000-0000-0000-000000001901', 'otros', 'otros-otros', 'Producto prueba', 'buen_estado', 'en_subasta', 100);
insert into public.subastas(id, producto_id, vendedor_id, estado, precio_actual, inicia_en, finaliza_en)
values ('00000000-0000-0000-0000-000000001906', '00000000-0000-0000-0000-000000001905', '00000000-0000-0000-0000-000000001901', 'activa', 120, now() - interval '1 hour', now() - interval '1 minute');
insert into moderacion.cuentas(usuario_id, estado) values ('00000000-0000-0000-0000-000000001901', 'en_revision');
do $$ begin perform public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000001906'); end $$;
set local role anon;
select is((select count(*) from public.subastas where id='00000000-0000-0000-0000-000000001906')
  + (select count(*) from public.productos where id='00000000-0000-0000-0000-000000001905'),
  0::bigint, 'expired auction without winner stays private');
reset role;
select * from finish();
rollback;
