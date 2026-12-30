-- El vendedor no puede escribir directo lo que controla la subasta.
begin;
select plan(26);

insert into auth.users(id) values
  ('00000000-0000-0000-0000-000000002401'),
  ('00000000-0000-0000-0000-000000002402');
insert into public.usuarios(id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-000000002401','71002401','Vendedor Test'),
  ('00000000-0000-0000-0000-000000002402','71002402','Comprador Test');

update auth.users set phone_confirmed_at = now() where id = '00000000-0000-0000-0000-000000002401';
insert into storage.objects(bucket_id, name) values ('fotos-productos', '00000000-0000-0000-0000-000000002401/bbbbbbbb-0000-0000-0000-000000000001.jpg');

-- 2410: subasta existente. 2421-2426: productos sin subasta para altas falsificadas.
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '00000000-0000-0000-0000-000000002401',
       'otros','otros-otros','Producto ' || n,'buen_estado','en_subasta',100
  from unnest(array[2410,2421,2422,2423,2424,2425,2426]) as n;
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002411','00000000-0000-0000-0000-000000002410',
  '00000000-0000-0000-0000-000000002401','activa',100,now()-interval '1 hour',now()+interval '1 hour');

create temporary table antes as
select (select to_jsonb(s) from public.subastas s where id='00000000-0000-0000-0000-000000002411') as subasta,
       (select to_jsonb(p) from public.productos p where id='00000000-0000-0000-0000-000000002410') as producto;

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002401","iss":"https://proyecto.supabase.co/auth/v1"}';

select throws_ok($$update public.subastas set precio_actual=999999 where id='00000000-0000-0000-0000-000000002411'$$, '42501', null, 'update precio_actual rechazado');
select throws_ok($$update public.subastas set total_pujas=50 where id='00000000-0000-0000-0000-000000002411'$$, '42501', null, 'update total_pujas rechazado');
select throws_ok($$update public.subastas set ganador_id='00000000-0000-0000-0000-000000002402' where id='00000000-0000-0000-0000-000000002411'$$, '42501', null, 'update ganador_id rechazado');
select throws_ok($$update public.subastas set estado='finalizada' where id='00000000-0000-0000-0000-000000002411'$$, '42501', null, 'update estado rechazado');
select throws_ok($$update public.subastas set finaliza_en=now()-interval '1 second' where id='00000000-0000-0000-0000-000000002411'$$, '42501', null, 'update finaliza_en rechazado');
select throws_ok($$update public.subastas set finalizada_real_en=now() where id='00000000-0000-0000-0000-000000002411'$$, '42501', null, 'update finalizada_real_en rechazado');
select throws_ok($$update public.subastas set precio_reserva=500000 where id='00000000-0000-0000-0000-000000002411'$$, '42501', null, 'update precio_reserva rechazado');
select throws_ok($$update public.productos set estado='vendido' where id='00000000-0000-0000-0000-000000002410'$$, '42501', null, 'update productos.estado rechazado');
select throws_ok($$update public.productos set vendedor_id='00000000-0000-0000-0000-000000002402' where id='00000000-0000-0000-0000-000000002410'$$, '42501', null, 'update productos.vendedor_id rechazado');

select throws_ok($$insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002421','00000000-0000-0000-0000-000000002401','activa',5000,now(),now()+interval '1 hour')$$, '42501', null, 'alta con precio distinto al base rechazada');
select throws_ok($$insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,total_pujas,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002422','00000000-0000-0000-0000-000000002401','activa',100,9,now(),now()+interval '1 hour')$$, '42501', null, 'alta con pujas rechazada');
select throws_ok($$insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,ganador_id,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002423','00000000-0000-0000-0000-000000002401','activa',100,'00000000-0000-0000-0000-000000002402',now(),now()+interval '1 hour')$$, '42501', null, 'alta con ganador rechazada');
select throws_ok($$insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002424','00000000-0000-0000-0000-000000002401','finalizada',100,now(),now()+interval '1 hour')$$, '42501', null, 'alta finalizada rechazada');
select throws_ok($$insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002425','00000000-0000-0000-0000-000000002401','cancelada',100,now(),now()+interval '1 hour')$$, '42501', null, 'alta cancelada rechazada');
select throws_ok($$insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en,finalizada_real_en)
  values ('00000000-0000-0000-0000-000000002426','00000000-0000-0000-0000-000000002401','activa',100,now(),now()+interval '1 hour',now())$$, '42501', null, 'alta con cierre real rechazada');

reset role;
select is((select to_jsonb(s) from public.subastas s where id='00000000-0000-0000-0000-000000002411'), (select subasta from antes), 'la subasta no cambió');
select is((select to_jsonb(p) from public.productos p where id='00000000-0000-0000-0000-000000002410'), (select producto from antes), 'el producto no cambió');
select is((select count(*)::int from public.subastas where vendedor_id='00000000-0000-0000-0000-000000002401'), 1, 'ninguna alta falsificada quedó guardada');

-- Flujos legítimos.
set local role authenticated;
select lives_ok($$insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base,fotos)
  values ('00000000-0000-0000-0000-000000002430','00000000-0000-0000-0000-000000002401','otros','otros-otros','Publicado','buen_estado','en_subasta',250.50,'["https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/00000000-0000-0000-0000-000000002401/bbbbbbbb-0000-0000-0000-000000000001.jpg"]')$$, 'publicar: alta de producto');
select lives_ok($$insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002431','00000000-0000-0000-0000-000000002430','00000000-0000-0000-0000-000000002401','activa',250.50,10,now(),now()+interval '1 hour') returning id$$, 'publicar: alta de subasta');
insert into public.tiendas(id,usuario_id,slug) values ('00000000-0000-0000-0000-000000002440','00000000-0000-0000-0000-000000002401','tienda-t24');
select lives_ok($$update public.productos set tienda_id='00000000-0000-0000-0000-000000002440', titulo='Publicado editado' where id='00000000-0000-0000-0000-000000002430'$$, 'vendedor vincula tienda y edita título');
select is((select tienda_id from public.productos where id='00000000-0000-0000-0000-000000002430'), '00000000-0000-0000-0000-000000002440'::uuid, 'tienda vinculada');

set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002402"}';
select is(public.procesar_puja('00000000-0000-0000-0000-000000002431','00000000-0000-0000-0000-000000002402',300)->>'ok', 'true', 'la puja sigue funcionando');

reset role;
update public.subastas set finaliza_en=now()-interval '1 second', inicia_en=now()-interval '1 hour' where id='00000000-0000-0000-0000-000000002431';
set local role authenticated;
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000002431'), 1, 'el cierre sigue funcionando');
reset role;
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000002431'), 'finalizada', 'subasta finalizada');
select is((select estado::text from public.productos where id='00000000-0000-0000-0000-000000002430'), 'reservado', 'producto reservado');

select * from finish();
rollback;
