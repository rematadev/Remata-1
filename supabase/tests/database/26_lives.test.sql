-- Lives y productos en vivo: estados, propiedad, precio y lectura pública.
begin;
select plan(45);

-- 2601 vendedor, 2602 otro verificado, 2603 sin verificar, 2604 restringido.
insert into auth.users(id, phone_confirmed_at) values
  ('00000000-0000-0000-0000-000000002601', now()),
  ('00000000-0000-0000-0000-000000002602', now()),
  ('00000000-0000-0000-0000-000000002603', null),
  ('00000000-0000-0000-0000-000000002604', now());
insert into public.usuarios(id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-000000002601','71002601','Vendedor Live'),
  ('00000000-0000-0000-0000-000000002602','71002602','Otro Verificado'),
  ('00000000-0000-0000-0000-000000002603','71002603','Sin Verificar'),
  ('00000000-0000-0000-0000-000000002604','71002604','Restringido Test');
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002604','en_revision');
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base) values
  ('00000000-0000-0000-0000-000000002610','00000000-0000-0000-0000-000000002601','otros','otros-otros','Borrador libre','buen_estado','borrador',100),
  ('00000000-0000-0000-0000-000000002611','00000000-0000-0000-0000-000000002601','otros','otros-otros','Subasta con pujas','buen_estado','en_subasta',100),
  ('00000000-0000-0000-0000-000000002612','00000000-0000-0000-0000-000000002601','otros','otros-otros','Ya vendido','buen_estado','vendido',100),
  ('00000000-0000-0000-0000-000000002613','00000000-0000-0000-0000-000000002602','otros','otros-otros','Producto ajeno','buen_estado','borrador',100);
insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,total_pujas,ganador_id,inicia_en,finaliza_en)
values ('00000000-0000-0000-0000-000000002621','00000000-0000-0000-0000-000000002611','00000000-0000-0000-0000-000000002601',
  'activa',180,1,'00000000-0000-0000-0000-000000002602',now()-interval '1 hour',now()+interval '1 hour');
insert into public.pujas(subasta_id,comprador_id,monto) values
  ('00000000-0000-0000-0000-000000002621','00000000-0000-0000-0000-000000002602',180);

select has_table('public','lives','lives existe');
select has_table('public','live_productos','live_productos existe');
select has_table('public','live_canales','live_canales existe');

set local role anon;
select throws_ok($$select public.crear_live('Anon')$$, '42501', null, 'anon no puede crear un live');
select throws_ok($$select * from public.live_canales$$, '42501', null, 'anon no lee las claves');
reset role;

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002603"}';
select is(public.crear_live('Mi live')->>'codigo', 'NO_VERIFICADO', 'sin verificar no puede');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002604"}';
select is(public.crear_live('Mi live')->>'codigo', 'CUENTA_RESTRINGIDA', 'restringido no puede');

set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002601"}';
select is(public.crear_live('   ')->>'codigo', 'TITULO_INVALIDO', 'título vacío');
select is(public.crear_live('Mi live')->>'ok', 'true', 'crea un live');
select is(public.crear_live('Otro live')->>'codigo', 'LIVE_ABIERTO', 'solo un live sin finalizar');
select is((select estado::text from public.lives), 'preparando', 'nace preparando');
select throws_ok($$insert into public.lives(vendedor_id,titulo) values ('00000000-0000-0000-0000-000000002601','x')$$, '42501', null, 'sin insert directo');
select throws_ok($$update public.lives set estado='en_vivo'$$, '42501', null, 'sin update directo');
select throws_ok($$select * from public.live_canales$$, '42501', null, 'authenticated no lee las claves');
select throws_ok($$insert into public.live_canales(live_id,channel_arn,stream_key) select id,'a','k' from public.lives$$, '42501', null, 'authenticated no escribe las claves');

select is(public.agregar_producto_live((select id from public.lives),'00000000-0000-0000-0000-000000002613',100)->>'codigo', 'PRODUCTO_NO_ENCONTRADO', 'no agrega productos ajenos');
select is(public.agregar_producto_live((select id from public.lives),'00000000-0000-0000-0000-000000002612',100)->>'codigo', 'PRODUCTO_NO_DISPONIBLE', 'no agrega vendidos');
select is(public.agregar_producto_live((select id from public.lives),'00000000-0000-0000-0000-000000002610',0)->>'codigo', 'PRECIO_INVALIDO', 'precio mínimo 1');
select is(public.agregar_producto_live((select id from public.lives),'00000000-0000-0000-0000-000000002611',180)->>'codigo', 'PRECIO_NO_SUPERA_PUJA', 'igual a la puja no alcanza');
select is(public.agregar_producto_live((select id from public.lives),'00000000-0000-0000-0000-000000002610',90)->>'ok', 'true', 'agrega un borrador');
select is(public.agregar_producto_live((select id from public.lives),'00000000-0000-0000-0000-000000002611',180.01)->>'ok', 'true', 'agrega uno en subasta sobre la puja');
select is(public.agregar_producto_live((select id from public.lives),'00000000-0000-0000-0000-000000002610',90)->>'codigo', 'PRODUCTO_REPETIDO', 'sin repetir');
select throws_ok($$update public.live_productos set precio=1$$, '42501', null, 'sin update directo de productos en vivo');
select is(public.actualizar_precio_live((select id from public.live_productos where producto_id='00000000-0000-0000-0000-000000002611'),170)->>'codigo', 'PRECIO_NO_SUPERA_PUJA', 'editar bajo la puja se rechaza');
select is((select precio from public.live_productos where producto_id='00000000-0000-0000-0000-000000002611'), 180.01::numeric(12,2), 'el precio no cambió');

set local role anon;
set local request.jwt.claims='{}';
select is((select count(*)::int from public.lives), 0, 'preparando no es público');
select is((select count(*)::int from public.live_productos), 0, 'sus productos tampoco');

reset role;
create temporary table l as select id from public.lives;
grant select on l to authenticated, anon;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002602"}';
select is(public.iniciar_live((select id from l))->>'codigo', 'LIVE_NO_ENCONTRADO', 'otro no inicia mi live');
select is(public.mostrar_producto_live((select id from l), null)->>'codigo', 'LIVE_NO_ENCONTRADO', 'otro no cambia lo mostrado');

set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002601"}';
select is(public.iniciar_live((select id from l))->>'ok', 'true', 'inicia');
select is(public.iniciar_live((select id from l))->>'codigo', 'ESTADO_LIVE', 'no inicia dos veces');
select is(public.mostrar_producto_live((select id from l), (select id from public.live_productos where producto_id='00000000-0000-0000-0000-000000002610'))->>'ok', 'true', 'marca el mostrado');
select is(public.mostrar_producto_live((select id from l), '00000000-0000-0000-0000-000000009999')->>'codigo', 'PRODUCTO_NO_ENCONTRADO', 'no muestra productos de afuera');
select is(public.actualizar_precio_live((select id from public.live_productos where producto_id='00000000-0000-0000-0000-000000002610'),75)->>'ok', 'true', 'edita el precio en vivo');

set local role anon;
set local request.jwt.claims='{}';
select is((select estado::text from public.lives), 'en_vivo', 'en vivo es público');
select is((select count(*)::int from public.live_productos), 2, 'y sus productos');
select is((select precio from public.live_productos where producto_id='00000000-0000-0000-0000-000000002610'), 75::numeric(12,2), 'precio nuevo visible');
select is((select producto_mostrado_id from public.lives), (select id from public.live_productos where producto_id='00000000-0000-0000-0000-000000002610'), 'producto mostrado visible');

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002601"}';
select is(public.finalizar_live((select id from l))->>'ok', 'true', 'finaliza');
select is(public.finalizar_live((select id from l))->>'codigo', 'ESTADO_LIVE', 'no finaliza dos veces');
select is(public.actualizar_precio_live((select id from public.live_productos where producto_id='00000000-0000-0000-0000-000000002610'),80)->>'codigo', 'ESTADO_LIVE', 'no edita tras finalizar');
select is(public.crear_live('Segundo live')->>'ok', 'true', 'tras finalizar puede crear otro');

reset role;
grant select on l to service_role;
set local role service_role;
insert into public.live_canales(live_id,channel_arn,ingest_endpoint,stream_key) select id,'arn:test','ingesta.test','clave' from l;
reset role;
select is((select count(*)::int from public.live_canales), 1, 'service_role escribe las claves');
select is((select count(*)::int from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename in ('lives','live_productos')), 2, 'realtime publica lives y productos');
select is((select count(*)::int from pg_publication_tables where pubname='supabase_realtime' and tablename='live_canales'), 0, 'las claves no se publican');

select * from finish();
rollback;
