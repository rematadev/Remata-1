-- Lo que queda "Sin publicar" 7 días sin actividad se archiva, y su dueño lo recupera.
begin;
select plan(48);

-- 6201 y 6202 venden, 6203 queda restringido, 6204 compra.
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, now() from generate_series(6201,6204) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7200' || n, 'Usuario ' || n
  from generate_series(6201,6204) as n;

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', format('{"sub":"%s"}', pg_temp.uid(n)), true) $$;
create function pg_temp.borrador(n int, quieto interval default '8 days', dueno int default 6201,
  estado text default 'borrador') returns void language sql
as $$
  insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base, actividad_en)
  values (pg_temp.uid(n), pg_temp.uid(dueno), 'otros', 'otros-otros', 'Florero rápido', 'aceptable',
    estado::public.estado_producto, 50, now() - quieto)
$$;
create function pg_temp.fila(n int) returns text language sql security definer
as $$
  select estado::text || ' ' || (archivado_inactivo_en is not null)::text from public.productos where id = pg_temp.uid(n)
$$;
create function pg_temp.reiniciado(n int) returns boolean language sql security definer
as $$ select actividad_en = now() from public.productos where id = pg_temp.uid(n) $$;
create function pg_temp.envejecer(n int) returns void language sql security definer
as $$ update public.productos set actividad_en = now() - interval '8 days' where id = pg_temp.uid(n) $$;

select pg_temp.borrador(6210, '6 days');
select pg_temp.borrador(6211, '6 days 23 hours 59 minutes 59 seconds');
select pg_temp.borrador(6212, '7 days');
select pg_temp.borrador(6213, '30 days');
select pg_temp.borrador(n) from generate_series(6220,6229) as n;
select pg_temp.borrador(6230, dueno => 6202);
select pg_temp.borrador(6231, dueno => 6203);
select pg_temp.borrador(6232, estado => 'vendido');
select pg_temp.borrador(6233, estado => 'archivado');
select pg_temp.borrador(6234, estado => 'en_subasta');
select pg_temp.borrador(6235, estado => 'reservado');

-- 6240 en preparación (6201), 6241 al aire (6202), 6242 terminado (6201).
insert into public.lives(id, vendedor_id, titulo, estado) values
  (pg_temp.uid(6240), pg_temp.uid(6201), 'Live en preparación', 'preparando'),
  (pg_temp.uid(6241), pg_temp.uid(6202), 'Live al aire', 'en_vivo'),
  (pg_temp.uid(6242), pg_temp.uid(6201), 'Live terminado', 'finalizado');
insert into public.live_productos(id, live_id, producto_id, precio, orden) values
  (pg_temp.uid(6250), pg_temp.uid(6240), pg_temp.uid(6220), 50, 1),
  (pg_temp.uid(6251), pg_temp.uid(6241), pg_temp.uid(6230), 50, 1),
  (pg_temp.uid(6252), pg_temp.uid(6242), pg_temp.uid(6221), 50, 1),
  (pg_temp.uid(6253), pg_temp.uid(6242), pg_temp.uid(6222), 50, 2),
  (pg_temp.uid(6254), pg_temp.uid(6242), pg_temp.uid(6223), 50, 3),
  (pg_temp.uid(6255), pg_temp.uid(6242), pg_temp.uid(6224), 50, 4),
  (pg_temp.uid(6256), pg_temp.uid(6242), pg_temp.uid(6225), 50, 5);

-- Reservas: 6222 abierta, 6223 pagada, 6224 vencida, 6225 vencida con un QR todavía pendiente.
insert into public.live_reservas(id, live_id, live_producto_id, producto_id, vendedor_id, comprador_id, precio, moneda,
  vence_en, estado, producto_estado_previo)
select pg_temp.uid(r), pg_temp.uid(6242), pg_temp.uid(lp), pg_temp.uid(p), pg_temp.uid(6201), pg_temp.uid(6204), 50, 'BOB',
  now() + interval '10 minutes', e::public.estado_reserva_live, 'borrador'
  from (values (6262, 6253, 6222, 'abierta'), (6263, 6254, 6223, 'pagada'),
    (6264, 6255, 6224, 'vencida'), (6265, 6256, 6225, 'vencida')) as v(r, lp, p, e);
insert into public.pagos(live_reserva_id, comprador_id, vendedor_id, producto_id, monto, moneda, proveedor,
  referencia, contenido_qr, vence_en)
values (pg_temp.uid(6265), pg_temp.uid(6204), pg_temp.uid(6201), pg_temp.uid(6225), 50, 'BOB', 'simulado',
  'ref-6225', 'qr', now());

-- 6226 volvió a "Sin publicar" tras una subasta sin ganador; 6227 es una subasta pausada por la moderación.
insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en)
values (pg_temp.uid(6226), pg_temp.uid(6201), 'finalizada', 50, 10, now() - interval '20 days', now() - interval '19 days'),
       (pg_temp.uid(6227), pg_temp.uid(6201), 'cancelada', 50, 10, now() - interval '20 days', now() - interval '19 days');
update public.productos set estado = 'archivado' where id = pg_temp.uid(6227);
select pg_temp.envejecer(6227);

select ok(has_function_privilege('authenticated', 'public.recuperar_producto(uuid)', 'execute'), 'authenticated recupera');
select ok(not has_function_privilege('anon', 'public.recuperar_producto(uuid)', 'execute'), 'anon no recupera');
select ok(not has_function_privilege('authenticated', 'moderacion.archivar_inactivos()', 'execute')
  and not has_function_privilege('service_role', 'moderacion.archivar_inactivos()', 'execute'), 'nadie archiva a mano');
select is(
  (select string_agg(prosecdef::text || ' ' || array_to_string(proconfig, ','), ';' order by proname) from pg_proc
    where oid in ('public.recuperar_producto(uuid)'::regprocedure, 'moderacion.archivar_inactivos()'::regprocedure)),
  'true search_path="";true search_path=""', 'security definer con search_path vacío');
select is((select schedule from cron.job where jobname = 'archivar-inactivos'), '15 * * * *', 'corre cada hora');
select col_not_null('public', 'productos', 'actividad_en', 'la actividad es obligatoria');
select col_default_is('public', 'productos', 'actividad_en', 'now()', 'arranca al crear o al publicar la migración');
select col_is_null('public', 'productos', 'archivado_inactivo_en', 'la marca de inactivo es opcional');

select is(moderacion.archivar_inactivos(), 7, 'archiva solo lo que corresponde');
select is(pg_temp.fila(6210), 'borrador false', 'a los 6 días sigue');
select is(pg_temp.fila(6211), 'borrador false', 'un segundo antes de los 7 días sigue');
select is(pg_temp.fila(6212), 'archivado true', 'a los 7 días se archiva');
select is(pg_temp.fila(6213), 'archivado true', 'más viejo también');
select is(pg_temp.fila(6220), 'borrador false', 'en un live en preparación no');
select is(pg_temp.fila(6230), 'borrador false', 'en un live al aire no');
select is(pg_temp.fila(6221), 'archivado true', 'un live terminado no lo protege');
select is(pg_temp.fila(6222), 'borrador false', 'con reserva abierta no');
select is(pg_temp.fila(6223), 'borrador false', 'con compra pagada no');
select is(pg_temp.fila(6224), 'archivado true', 'una reserva vencida no lo protege');
select is(pg_temp.fila(6225), 'borrador false', 'con un pago pendiente no');
select is(pg_temp.fila(6226), 'borrador false', 'lo que tuvo subasta no está en Sin publicar');
select is(pg_temp.fila(6227), 'archivado false', 'la subasta pausada queda como estaba');
select is(pg_temp.fila(6232) || ', ' || pg_temp.fila(6233) || ', ' || pg_temp.fila(6234) || ', ' || pg_temp.fila(6235),
  'vendido false, archivado false, en_subasta false, reservado false', 'los demás estados no cambian');

-- Lo archivado sigue siendo privado.
set local role anon;
set local request.jwt.claims = '{}';
select is((select count(*)::int from public.productos where id = pg_temp.uid(6212)), 0, 'anon no lo ve');
set local role authenticated;
select pg_temp.como(6202);
select is((select count(*)::int from public.productos where id = pg_temp.uid(6212)), 0, 'otra persona no lo ve');
select pg_temp.como(6201);
select is((select count(*)::int from public.productos where id = pg_temp.uid(6212)), 1, 'su dueño sí');

-- Archivado no entra a un live ni se subasta.
select is(public.agregar_producto_live(pg_temp.uid(6240), pg_temp.uid(6212), 60)->>'codigo',
  'PRODUCTO_NO_DISPONIBLE', 'no entra a un live');
select is(public.publicar_borrador(pg_temp.uid(6212), 'Florero de cerámica', 'Sin golpes ni rajaduras.', 'hogar',
  'hogar-decoracion-iluminacion', 'buen_estado', 80, 20, '1d')->>'codigo', 'PRODUCTO_NO_DISPONIBLE', 'no se publica');
select throws_ok($$insert into public.subastas(producto_id, vendedor_id, estado, precio_actual, incremento_minimo,
    inicia_en, finaliza_en)
  values (pg_temp.uid(6212), pg_temp.uid(6201), 'activa', 50, 10, now(), now() + interval '1 day')$$,
  '42501', null, 'tampoco con un alta directa');

-- Recuperar.
select pg_temp.como(6202);
select is(public.recuperar_producto(pg_temp.uid(6212))->>'codigo', 'PRODUCTO_NO_ENCONTRADO', 'ajeno');
select is(pg_temp.fila(6212), 'archivado true', 'sigue archivado');
set local request.jwt.claims = '{}';
select is(public.recuperar_producto(pg_temp.uid(6212))->>'codigo', 'SIN_SESION', 'sin sesión');
reset role;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(6203), 'baneada');
update public.productos set estado = 'archivado', archivado_inactivo_en = now() where id = pg_temp.uid(6231);
set local role authenticated;
select pg_temp.como(6203);
select is(public.recuperar_producto(pg_temp.uid(6231))->>'codigo', 'CUENTA_RESTRINGIDA', 'restringido');
select is(pg_temp.fila(6231), 'archivado true', 'sigue archivado el de la cuenta restringida');
select pg_temp.como(6201);
select is(public.recuperar_producto(pg_temp.uid(6227))->>'codigo', 'PRODUCTO_NO_ARCHIVADO',
  'una subasta pausada no se recupera así');
select is(pg_temp.fila(6227), 'archivado false', 'y queda igual');
select is(public.recuperar_producto(pg_temp.uid(6212)), '{"ok":true}'::jsonb, 'su dueño lo recupera');
select is(pg_temp.fila(6212) || ' ' || pg_temp.reiniciado(6212)::text, 'borrador false true',
  'vuelve a Sin publicar con 7 días nuevos');
select is(public.recuperar_producto(pg_temp.uid(6212)), '{"ok":true}'::jsonb, 'tocar dos veces no falla');

-- La actividad la maneja la base.
select throws_ok($$update public.productos set actividad_en = now() + interval '1 year' where id = pg_temp.uid(6210)$$,
  '42501', null, 'el cliente no estira el plazo');
select throws_ok($$update public.productos set archivado_inactivo_en = null where id = pg_temp.uid(6213)$$,
  '42501', null, 'ni borra la marca');
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, precio_base,
  actividad_en, archivado_inactivo_en)
values (pg_temp.uid(6270), pg_temp.uid(6201), 'otros', 'otros-otros', 'Florero nuevo', 'aceptable', 50,
  now() + interval '1 year', now());
select is(pg_temp.fila(6270) || ' ' || pg_temp.reiniciado(6270)::text, 'borrador false true',
  'ni la elige al crear');
update public.productos set titulo = 'Florero azul' where id = pg_temp.uid(6210);
select ok(pg_temp.reiniciado(6210), 'editar reinicia los 7 días');

-- Salir de un live, terminarlo o soltar una reserva también.
select is(public.quitar_producto_live(pg_temp.uid(6250))->>'ok', 'true', 'se quita del live abierto');
select ok(pg_temp.reiniciado(6220), 'quitarlo reinicia los 7 días');
select pg_temp.envejecer(6220);
reset role;
select is(moderacion.archivar_inactivos(), 1, 'quitado del live abierto ya no está protegido');
set local role authenticated;
select pg_temp.como(6202);
select is(public.finalizar_live(pg_temp.uid(6241))->>'ok', 'true', 'termina el live');
select ok(pg_temp.reiniciado(6230), 'que termine el live reinicia los 7 días');

select * from finish();
rollback;
