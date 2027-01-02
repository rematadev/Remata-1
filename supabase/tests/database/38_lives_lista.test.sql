-- Lista del live: las operaciones se comprueban con los roles y RPC de la app.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)), true) $$;
-- Permite que pgTAP informe cada RPC faltante en la base anterior sin abortar la transacción.
create function pg_temp.rpc(sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin execute sql into r; return r;
exception when undefined_function then return jsonb_build_object('sqlstate', sqlstate);
end;
$$;
create function pg_temp.error(c text, m text) returns jsonb language sql
as $$ select jsonb_build_object('ok', false, 'codigo', c, 'error', m) $$;
create function pg_temp.alta(n int, precio numeric default 50) returns jsonb language sql
as $$ select public.agregar_producto_live(pg_temp.uid(3830), pg_temp.uid(n), precio) $$;
create function pg_temp.item(n int) returns uuid language sql
as $$ select id from public.live_productos where live_id = pg_temp.uid(3830) and producto_id = pg_temp.uid(n) $$;
create function pg_temp.mostrar(n int) returns jsonb language sql
as $$ select public.mostrar_producto_live(pg_temp.uid(3830), pg_temp.item(n)) $$;
create function pg_temp.pasar(desde uuid) returns jsonb language sql
as $$ select pg_temp.rpc(format('select public.pasar_siguiente_live(%L::uuid, %L::uuid)', pg_temp.uid(3830), desde)) $$;
create function pg_temp.reordenar(ids uuid[]) returns jsonb language sql
as $$ select pg_temp.rpc(format('select public.reordenar_productos_live(%L::uuid, %L::uuid[])', pg_temp.uid(3830), ids)) $$;
create function pg_temp.quitar(id uuid) returns jsonb language sql
as $$ select pg_temp.rpc(format('select public.quitar_producto_live(%L::uuid)', id)) $$;
create function pg_temp.editar(id uuid, precio numeric, descripcion text) returns jsonb language sql
as $$ select pg_temp.rpc(format('select public.editar_producto_live(%L::uuid, %L::numeric, %L::text)', id, precio, descripcion)) $$;
create function pg_temp.carga(n int, descripcion text) returns jsonb language sql
as $$ select pg_temp.rpc(format('select public.crear_producto_live(%L::uuid, %L::uuid, %L, 50, %L, %L, %L)',
  pg_temp.uid(3830), pg_temp.uid(n), 'Florero de cerámica', 'buen_estado',
  pg_temp.uid(3801)::text || '/bbbbbbbb-0000-0000-0000-000000000001.jpg', descripcion)) $$;
create function pg_temp.ahora() returns uuid language sql
as $$ select producto_mostrado_id from public.lives where id = pg_temp.uid(3830) $$;
create function pg_temp.salio(n int) returns text language sql
as $$ select to_jsonb(lp)->>'salio_en' from public.live_productos lp where id = pg_temp.item(n) $$;
create function pg_temp.espera() returns integer[] language sql
as $$ select coalesce(array_agg(right(producto_id::text, 4)::int order by (to_jsonb(lp)->>'orden')::int, producto_id), '{}')
  from public.live_productos lp where live_id = pg_temp.uid(3830) and id is distinct from pg_temp.ahora()
    and to_jsonb(lp)->>'salio_en' is null and to_jsonb(lp)->>'quitado_en' is null $$;

insert into auth.users(id, phone_confirmed_at)
select pg_temp.uid(n), now() from generate_series(3801,3804) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7300' || n, 'Usuario ' || n from generate_series(3801,3804) n;
insert into public.lives(id, vendedor_id, titulo) values
  (pg_temp.uid(3830), pg_temp.uid(3801), 'La lista'), (pg_temp.uid(3831), pg_temp.uid(3804), 'Sin productos');
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, descripcion, condicion, estado, precio_base)
select pg_temp.uid(n), pg_temp.uid(3801), 'otros', 'otros-otros', 'Producto ' || n, 'Descripción original.',
  'buen_estado', (case when n = 3814 then 'en_subasta' else 'borrador' end)::public.estado_producto, 50
  from generate_series(3810,3816) n;
insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, total_pujas, inicia_en, finaliza_en)
values (pg_temp.uid(3814), pg_temp.uid(3801), 'activa', 40, 1, now() - interval '1 day', now() + interval '1 day');
insert into storage.objects(bucket_id, name)
values ('fotos-productos', pg_temp.uid(3801)::text || '/bbbbbbbb-0000-0000-0000-000000000001.jpg');
-- 3815 se publica más abajo: necesita una foto.
update public.productos set fotos = jsonb_build_array('https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/'
  || pg_temp.uid(3801) || '/bbbbbbbb-0000-0000-0000-000000000001.jpg') where id = pg_temp.uid(3815);

set local role authenticated;
select pg_temp.como(3801);
select pg_temp.alta(n) from unnest(array[3811,3810,3812,3813,3814,3815,3816]) n;
select is(pg_temp.espera(), array[3811,3810,3812,3813,3814,3815,3816], 'alta de catálogo al final, no por id');
select is(pg_temp.carga(3817,'  muy corta  '),
  pg_temp.error('DESCRIPCION_INVALIDA','La descripción tiene que tener entre 10 y 2000 caracteres.'), 'carga: mínimo de descripción');
select is(pg_temp.carga(3817,repeat('x',2001))->>'codigo', 'DESCRIPCION_INVALIDA', 'carga: máximo de descripción');
select is((select count(*) from public.productos where id = pg_temp.uid(3817)), 0::bigint, 'la carga rechazada no crea una publicación');
select is(pg_temp.carga(3817,'  Descripción de muestra.  ')->>'ok', 'true', 'carga con descripción');
select is((select descripcion from public.productos where id = pg_temp.uid(3817)), 'Descripción de muestra.', 'descripción normalizada');
select is(pg_temp.carga(3817,'Descripción de muestra.')->>'live_producto_id', pg_temp.item(3817)::text, 'reintento con descripción conserva la fila');
select is(pg_temp.espera(), array[3811,3810,3812,3813,3814,3815,3816,3817], 'carga rápida al final, una sola vez');

select is(pg_temp.pasar(null), pg_temp.error('LIVE_NO_ACTIVO','El live no está al aire.'), 'no pasa durante preparación');
select is(pg_temp.mostrar(3816)->>'ok', 'true', 'se puede previsualizar');
select is(pg_temp.salio(3816), null, 'la vista previa no consume el turno');
select is(pg_temp.mostrar(null)->>'ok', 'true', 'se puede ocultar la vista previa');
select is(pg_temp.reordenar(array[pg_temp.item(3810),pg_temp.item(3810)]),
  pg_temp.error('LISTA_CAMBIO','La lista cambió. Actualizala y volvé a intentar.'), 'rechaza duplicados y faltantes');
select is(pg_temp.reordenar(array[pg_temp.item(3811),pg_temp.item(3810),pg_temp.item(3812),pg_temp.item(3813),
  pg_temp.item(3814),pg_temp.item(3815),pg_temp.item(3816),pg_temp.uid(3899)]),
  pg_temp.error('LISTA_CAMBIO','La lista cambió. Actualizala y volvé a intentar.'), 'rechaza sustitución por un id que no corresponde');
select is(pg_temp.espera(), array[3811,3810,3812,3813,3814,3815,3816,3817], 'los reordenamientos rechazados no cambian la lista');
select is(pg_temp.reordenar(array[pg_temp.item(3810),pg_temp.item(3811),pg_temp.item(3812),pg_temp.item(3813),
  pg_temp.item(3814),pg_temp.item(3815),pg_temp.item(3816),pg_temp.item(3817)]), '{"ok":true}'::jsonb, 'reordena el conjunto exacto');
select is(pg_temp.mostrar(3816)->>'ok', 'true', 'previsualiza uno que no está primero');
create temp table test_items as select n, pg_temp.item(n) id from generate_series(3810,3817) n;
grant select on test_items to anon, authenticated;
select pg_temp.como(3802);
select is(public.reservar_producto_live((select id from test_items where n=3816),50)->>'codigo', 'LIVE_NO_ACTIVO', 'la vista previa no se compra');
select pg_temp.como(3801);
select public.iniciar_live(pg_temp.uid(3830));
select is(pg_temp.ahora(), pg_temp.item(3810), 'arranca con el primero, no con la vista previa');
select ok(pg_temp.salio(3810) is not null, 'el primero queda marcado como mostrado');
select is(pg_temp.salio(3816), null, 'la vista previa sigue sin salir');
select pg_temp.como(3804);
select is(public.iniciar_live(pg_temp.uid(3831)), '{"ok":true}'::jsonb, 'arranca sin productos');
select is((select producto_mostrado_id from public.lives where id=pg_temp.uid(3831)), null, 'sin productos la pantalla queda vacía');

select pg_temp.como(3802);
select is(pg_temp.pasar(pg_temp.item(3810)), pg_temp.error('LIVE_NO_ENCONTRADO','Live no encontrado.'), 'otro no pasa');
select is(pg_temp.reordenar('{}')->>'codigo', 'LIVE_NO_ENCONTRADO', 'otro no reordena');
select is(pg_temp.quitar(pg_temp.item(3810))->>'codigo', 'PRODUCTO_NO_ENCONTRADO', 'otro no quita');
select is(pg_temp.editar(pg_temp.item(3810),55,'Descripción nueva.')->>'codigo', 'PRODUCTO_NO_ENCONTRADO', 'otro no edita');
select is(public.reservar_producto_live(pg_temp.item(3811),50),
  pg_temp.error('PRODUCTO_PROXIMAMENTE','Este producto todavía no salió. Esperá a que aparezca en el live.'), 'D4: esperar su turno');
select is((select count(*) from public.live_reservas where live_id=pg_temp.uid(3830)), 0::bigint, 'D4: rechazo no crea reserva');
select is((select estado::text from public.live_productos where id=pg_temp.item(3811)), 'disponible', 'D4: no cambia la disponibilidad');
select is(pg_temp.ahora(), pg_temp.item(3810), 'D4: no cambia qué se muestra');
select is(public.reservar_producto_live(pg_temp.item(3810),50)->>'ok', 'true', 'reserva lo que ya salió');
select is(pg_temp.ahora(), pg_temp.item(3810), 'D2/D3: reservar no avanza por sí solo');

select pg_temp.como(3801);
select is(pg_temp.editar(pg_temp.item(3810),75,'Descripción nueva.'),
  pg_temp.error('PRODUCTO_RESERVADO','No podés cambiar el precio mientras está reservado.'), 'S6: no edita un reservado');
select is(pg_temp.quitar(pg_temp.item(3810)), pg_temp.error('PRODUCTO_RESERVADO','No podés quitar un producto reservado.'), 'no quita un reservado');
select is((select precio from public.live_reservas where live_producto_id=pg_temp.item(3810)), 50::numeric, 'S6: la reserva conserva el precio');
select is((select descripcion from public.productos where id=pg_temp.uid(3810)), 'Descripción original.', 'el rechazo no cambia la descripción');
select is(pg_temp.pasar(pg_temp.item(3810)), jsonb_build_object('ok',true,'live_producto_id',pg_temp.item(3811)), 'pasa el primero en espera');
select is(pg_temp.pasar(pg_temp.item(3810)), jsonb_build_object('ok',true,'live_producto_id',pg_temp.item(3811)), 'doble toque conserva el actual');
select is(pg_temp.mostrar(3810), pg_temp.error('PRODUCTO_RESERVADO','No podés mostrar un producto reservado.'), 'no vuelve a mostrar un reservado');
select ok(pg_temp.salio(3811) is not null and pg_temp.salio(3812) is null, 'pasó una sola fila');
select pg_temp.como(3802);
select public.liberar_reserva((select id from public.live_reservas where live_producto_id=pg_temp.item(3810)));
select is(pg_temp.espera(), array[3812,3813,3814,3815,3816,3817,3810], 'liberado fuera de pantalla vuelve al final');
select pg_temp.como(3803);
select is(public.reservar_producto_live(pg_temp.item(3810),50)->>'codigo', 'PRODUCTO_PROXIMAMENTE', 'el reencolado espera su nuevo turno');
select is(public.reservar_producto_live(pg_temp.item(3811),50)->>'ok', 'true', 'reserva el actual');
select public.liberar_reserva((select id from public.live_reservas where live_producto_id=pg_temp.item(3811)));
select is(pg_temp.ahora(), pg_temp.item(3811), 'el liberado que sigue en pantalla se queda');
select ok(pg_temp.salio(3811) is not null, 'no vuelve a la cola el actual');
select pg_temp.como(3801);
select pg_temp.mostrar(3812);
select pg_temp.mostrar(3813);
create temp table anterior as select pg_temp.salio(3812) marca;
select is(pg_temp.mostrar(3812)->>'ok', 'true', 'P3: vuelve a mostrar un producto que ya salió');
select is(pg_temp.salio(3812), (select marca from anterior), 'P3: respeta la primera salida del turno');
select pg_temp.mostrar(3813);
select pg_temp.como(3802);
select is(public.reservar_producto_live(pg_temp.item(3812),50)->>'ok', 'true', 'D4: compra un producto pasado');
select is(pg_temp.ahora(), pg_temp.item(3813), 'comprar uno pasado no mueve el actual');
reset role;
update public.live_reservas set vence_en = now() - interval '1 second' where live_producto_id=pg_temp.item(3812);
select public.vencer_reservas_live();
set local role authenticated;
select pg_temp.como(3801);
select is(pg_temp.espera(), array[3814,3815,3816,3817,3810,3812], 'vencido vuelve al final');
select is(pg_temp.editar(pg_temp.item(3814),40,'Descripción nueva.'),
  pg_temp.error('PRECIO_NO_SUPERA_PUJA','El precio tiene que superar la puja más alta.'), 'editar reutiliza el mínimo de la puja');
select is(pg_temp.editar(pg_temp.item(3814),60,'muy corta')->>'codigo', 'DESCRIPCION_INVALIDA', 'edición valida la descripción antes de cambiar el precio');
select is((select precio from public.live_productos where id=pg_temp.item(3814)), 50::numeric, 'el precio rechazado no se guarda');
select is(pg_temp.editar(pg_temp.item(3814),60,'  Descripción nueva.  ')->>'codigo', 'CON_PUJAS', 'con pujas no cambia la descripción');
select is(pg_temp.editar(pg_temp.item(3814),60,(select descripcion from public.productos where id=pg_temp.uid(3814))),
  '{"ok":true,"precio":60}'::jsonb, 'con la misma descripción sí edita el precio');
select is(pg_temp.quitar(pg_temp.item(3813)), '{"ok":true}'::jsonb, 'quita el actual');
select is(pg_temp.ahora(), null, 'quitar el actual despeja la pantalla');
select is((select estado::text from public.productos where id=pg_temp.uid(3813)), 'borrador', 'no altera la publicación');
select is(pg_temp.mostrar((select 3899)), '{"ok":true}'::jsonb, 'ocultar se mantiene');
select is(public.mostrar_producto_live(pg_temp.uid(3830),(select id from test_items where n=3813))->>'codigo', 'PRODUCTO_QUITADO', 'no muestra un quitado');
select is(pg_temp.alta(3813)->>'live_producto_id', (select id::text from test_items where n=3813), 'reagrega en la misma fila');
select is(pg_temp.espera(), array[3814,3815,3816,3817,3810,3812,3813], 'reagrega como siguiente al final');
select pg_temp.quitar(pg_temp.item(3815));
select pg_temp.quitar(pg_temp.item(3812));
select is(public.publicar_borrador(pg_temp.uid(3815),'Producto listo','Descripción válida.','otros','otros-otros',
  'buen_estado',80,10,'1d')->>'ok', 'true', 'la asociación quitada no bloquea publicar');

select pg_temp.como(3802);
select is(pg_temp.item(3812), null, 'el comprador no ve un quitado aunque lo haya reservado');
select is((select estado::text from public.live_reservas where live_producto_id=(select id from test_items where n=3812)), 'vencida', 'el comprador conserva su reserva histórica');
select is(public.reservar_producto_live((select id from test_items where n=3815),50),
  pg_temp.error('PRODUCTO_QUITADO','Este producto ya no está en el live.'), 'una compra desactualizada no entra tras quitar');
set local role anon;
select is(pg_temp.item(3815), null, 'el visitante no ve un quitado');
select throws_ok($$select public.pasar_siguiente_live(pg_temp.uid(3830),null)$$, '42501', null, 'anon no pasa');
set local role authenticated;
select pg_temp.como(3801);
reset role;
update public.productos set estado='vendido_externamente' where id=pg_temp.uid(3814);
set local role authenticated;
select is(pg_temp.pasar(null), jsonb_build_object('ok',true,'live_producto_id',pg_temp.item(3816)), 'salta un no vendible y un quitado');
select pg_temp.como(3802);
select public.reservar_producto_live(pg_temp.item(3816),50);
select pg_temp.como(3801);
select public.confirmar_pago_reserva((select id from public.live_reservas where live_producto_id=pg_temp.item(3816)));
select pg_temp.mostrar(3817);
select is(pg_temp.mostrar(3816)->>'codigo', 'PRODUCTO_VENDIDO', 'no vuelve a mostrar un vendido');
select is(pg_temp.quitar(pg_temp.item(3816))->>'codigo', 'PRODUCTO_VENDIDO', 'no quita un vendido');
select is(pg_temp.editar(pg_temp.item(3816),75,'Descripción nueva.')->>'codigo', 'PRODUCTO_VENDIDO', 'no edita un vendido');
select ok(pg_temp.salio(3816) is not null, 'el pago no reencola ni reinicia la salida');
select pg_temp.mostrar(3810);
select pg_temp.mostrar(3813);
select is(pg_temp.pasar(pg_temp.item(3813)), '{"ok":true,"live_producto_id":null}'::jsonb, 'sin siguiente vendible el prototipo despeja la pantalla');
select is(pg_temp.ahora(), null, 'pantalla vacía después del último');
select pg_temp.como(3803);
select public.reservar_producto_live(pg_temp.item(3817),50);
select pg_temp.como(3801);
select public.finalizar_live(pg_temp.uid(3830));
select pg_temp.como(3803);
select public.liberar_reserva((select id from public.live_reservas where live_producto_id=pg_temp.item(3817)));
select ok(pg_temp.salio(3817) is not null, 'un liberado después del fin no vuelve a la espera');

reset role;
select * from finish();
rollback;
