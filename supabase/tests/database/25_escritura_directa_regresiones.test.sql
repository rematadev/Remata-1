-- Regresiones de 20261222120000: upsert y MERGE no esquivan los triggers; `programada` sigue válida.
begin;
select plan(7);

insert into auth.users(id) values ('00000000-0000-0000-0000-000000002501');
insert into public.usuarios(id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-000000002501','71002501','Vendedor Test');
update auth.users set phone_confirmed_at = now() where id = '00000000-0000-0000-0000-000000002501';
insert into storage.objects(bucket_id, name) values ('fotos-productos', '00000000-0000-0000-0000-000000002501/bbbbbbbb-0000-0000-0000-000000000001.jpg');
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base,fotos)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '00000000-0000-0000-0000-000000002501',
       'otros','otros-otros','Producto ' || n,'buen_estado','en_subasta',100,'["https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/00000000-0000-0000-0000-000000002501/bbbbbbbb-0000-0000-0000-000000000001.jpg"]'::jsonb
  from unnest(array[2510,2520]) as n;
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002511','00000000-0000-0000-0000-000000002510',
  '00000000-0000-0000-0000-000000002501','activa',100,now()-interval '1 hour',now()+interval '1 hour');
create temporary table antes as
select (select to_jsonb(s) from public.subastas s where id='00000000-0000-0000-0000-000000002511') as subasta,
       (select to_jsonb(p) from public.productos p where id='00000000-0000-0000-0000-000000002510') as producto;

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002501","iss":"https://proyecto.supabase.co/auth/v1"}';

select throws_ok($$insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002510','00000000-0000-0000-0000-000000002501','activa',100,now(),now()+interval '2 hours')
  on conflict (producto_id) do update set precio_actual = 999999$$, '42501', null, 'upsert de subasta rechazado');
select throws_ok($$insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
  values ('00000000-0000-0000-0000-000000002510','00000000-0000-0000-0000-000000002501','otros','otros-otros','Producto 2510','buen_estado','vendido',100)
  on conflict (id) do update set estado = excluded.estado$$, '42501', null, 'upsert de productos.estado rechazado');
select throws_ok($$merge into public.subastas s using (values ('00000000-0000-0000-0000-000000002511'::uuid)) as v(id) on s.id = v.id
  when matched then update set precio_actual = 999999$$, '42501', null, 'MERGE sobre subastas rechazado');
select lives_ok($$insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,inicia_en,finaliza_en)
  values ('00000000-0000-0000-0000-000000002521','00000000-0000-0000-0000-000000002520','00000000-0000-0000-0000-000000002501','programada',100,now()+interval '1 day',now()+interval '2 days')$$,
  'alta legítima programada');

reset role;
select is((select to_jsonb(s) from public.subastas s where id='00000000-0000-0000-0000-000000002511'), (select subasta from antes), 'la subasta no cambió');
select is((select to_jsonb(p) from public.productos p where id='00000000-0000-0000-0000-000000002510'), (select producto from antes), 'el producto no cambió');
select is((select estado::text from public.subastas where id='00000000-0000-0000-0000-000000002521'), 'programada', 'la programada quedó guardada');

select * from finish();
rollback;
