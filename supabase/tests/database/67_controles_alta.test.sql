-- S1: controles de las altas directas de clientes en subastas y productos.
begin;
select plan(32);

insert into auth.users(id) values ('00000000-0000-0000-0000-000000006701');
insert into public.usuarios(id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-000000006701','71006701','Vendedor Test');
update auth.users set phone_confirmed_at = now() where id = '00000000-0000-0000-0000-000000006701';
insert into storage.objects(bucket_id, name) values ('fotos-productos', '00000000-0000-0000-0000-000000006701/bbbbbbbb-0000-0000-0000-000000000001.jpg');

-- Productos 001-030 sin subasta y uno viejo en dólares.
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base,fotos)
select ('00000000-0000-0000-0067-' || lpad(n::text, 12, '0'))::uuid, '00000000-0000-0000-0000-000000006701',
       'otros','otros-otros','Producto ' || n,'buen_estado','en_subasta',100,
       '["https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/00000000-0000-0000-0000-000000006701/bbbbbbbb-0000-0000-0000-000000000001.jpg"]'::jsonb
  from generate_series(1, 30) as n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base,moneda) values
  ('00000000-0000-0000-0067-000000000099','00000000-0000-0000-0000-000000006701','otros','otros-otros','Viejo','buen_estado','en_subasta',100,'USD');
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,moneda,precio_reserva,inicia_en,finaliza_en) values
  ('00000000-0000-0000-0000-000000006799','00000000-0000-0000-0067-000000000099','00000000-0000-0000-0000-000000006701',
   'activa',100,'USD',50,now()-interval '2 days',now()-interval '1 minute');

create function pg_temp.alta(p_n int, p_estado text, p_inicio interval, p_duracion interval,
  p_moneda text default 'BOB', p_reserva numeric default null) returns text language sql as $f$
  select format('insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,moneda,precio_reserva,inicia_en,finaliza_en)
    values (%L,%L,%L,100,%L,%L,now()+%L::interval,now()+%L::interval+%L::interval)',
    '00000000-0000-0000-0067-' || lpad(p_n::text, 12, '0'), '00000000-0000-0000-0000-000000006701',
    p_estado, p_moneda, p_reserva, p_inicio, p_inicio, p_duracion)
$f$;
create function pg_temp.producto(p_estado text, p_moneda text default 'BOB') returns text language sql as $f$
  select format('insert into public.productos(vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base,moneda)
    values (%L,''otros'',''otros-otros'',''Alta %s %s'',''buen_estado'',%L,100,%L)',
    '00000000-0000-0000-0000-000000006701', p_estado, p_moneda, p_estado, p_moneda)
$f$;

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000006701","iss":"https://proyecto.supabase.co/auth/v1"}';

-- S1a: las siete duraciones y ninguna otra.
select lives_ok(pg_temp.alta(n, 'activa', '0', d), 'duración ' || d || ' aceptada')
  from (values (1,'1 hour'::interval),(2,'3 hours'),(3,'6 hours'),(4,'12 hours'),(5,'24 hours'),(6,'72 hours'),(7,'168 hours')) as v(n,d);
select throws_ok(pg_temp.alta(8, 'activa', '0', d), '42501', 'La duración de la subasta no es una de las permitidas.', 'duración ' || d || ' rechazada')
  from (values ('59 minutes'::interval),('2 hours'),('1 hour 1 second'),('8 days'),('100 years')) as v(d);
select throws_ok(pg_temp.alta(8, 'programada', '1 day', '2 hours'), '42501', 'La duración de la subasta no es una de las permitidas.', 'programada con otra duración rechazada');

-- S1b: inicio.
select lives_ok(pg_temp.alta(9, 'activa', '-5 minutes', '1 hour'), 'activa que empezó hace 5 minutos aceptada');
select lives_ok(pg_temp.alta(10, 'activa', '5 minutes', '1 hour'), 'activa que empieza en 5 minutos aceptada');
select throws_ok(pg_temp.alta(11, 'activa', '-5 minutes -1 second', '1 hour'), '42501', 'Una subasta activa tiene que empezar ahora.', 'activa atrasada rechazada');
select throws_ok(pg_temp.alta(11, 'activa', '5 minutes 1 second', '1 hour'), '42501', 'Una subasta activa tiene que empezar ahora.', 'activa adelantada rechazada');
select lives_ok(pg_temp.alta(12, 'programada', '30 days', '1 hour'), 'programada futura aceptada');
select lives_ok(pg_temp.alta(13, 'programada', '0', '1 hour'), 'programada desde ahora aceptada');
select throws_ok(pg_temp.alta(14, 'programada', '-1 second', '1 hour'), '42501', 'Una subasta programada no puede empezar en el pasado.', 'programada en el pasado rechazada');

-- S1c: moneda y reserva.
select throws_ok(pg_temp.alta(14, 'activa', '0', '1 hour', 'USD'), '42501', 'La moneda tiene que ser BOB.', 'subasta en otra moneda rechazada');
select throws_ok(pg_temp.alta(14, 'activa', '0', '1 hour', 'BOB', 500), '42501', 'La subasta no puede tener precio de reserva.', 'precio de reserva rechazado');

-- S1d: productos.
select lives_ok(pg_temp.producto('borrador'), 'producto borrador aceptado');
select lives_ok(pg_temp.producto('en_subasta'), 'producto en_subasta aceptado');
select throws_ok(pg_temp.producto(e), '42501', 'Un producto nuevo solo puede ser borrador o estar en subasta.', 'producto ' || e || ' rechazado')
  from unnest(array['activo_precio_fijo','reservado','vendido','archivado']) as e;
select throws_ok(pg_temp.producto('borrador', 'USD'), '42501', 'La moneda tiene que ser BOB.', 'producto en otra moneda rechazado');
select throws_ok($$update public.productos set moneda='USD' where id='00000000-0000-0000-0067-000000000001'$$, '42501', 'La moneda tiene que ser BOB.', 'cambiar la moneda rechazado');

-- S1e: la fila vieja en otra moneda se sigue actualizando y cerrando.
select lives_ok($$update public.productos set titulo='Viejo editado', moneda='USD' where id='00000000-0000-0000-0067-000000000099'$$, 'fila vieja en USD se puede editar');
select is(public.finalizar_subastas_vencidas('00000000-0000-0000-0000-000000006799'), 1, 'fila vieja en USD con reserva se cierra');
reset role;

select * from finish();
rollback;
