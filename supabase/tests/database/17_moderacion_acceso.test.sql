begin;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000cd01', 'cuenta-activada@test.local'),
  ('00000000-0000-0000-0000-00000000cd02', 'cuenta-normal@test.local');
insert into public.usuarios (id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-00000000cd01', '71000061', 'Perfil en Prueba'),
  ('00000000-0000-0000-0000-00000000cd02', '71000062', 'Perfil sin Restricción');

insert into public.productos (id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base) values
  ('00000000-0000-0000-0000-00000000cd03', '00000000-0000-0000-0000-00000000cd02', 'otros', 'otros-otros', 'Producto reservado', 'buen_estado', 'reservado', 100),
  ('00000000-0000-0000-0000-00000000cd06', '00000000-0000-0000-0000-00000000cd02', 'otros', 'otros-otros', 'Producto en subasta', 'buen_estado', 'en_subasta', 100);
insert into public.subastas (id, producto_id, vendedor_id, estado, precio_actual, total_pujas, ganador_id, inicia_en, finaliza_en) values
  ('00000000-0000-0000-0000-00000000cd04', '00000000-0000-0000-0000-00000000cd03', '00000000-0000-0000-0000-00000000cd02', 'finalizada', 120, 1, '00000000-0000-0000-0000-00000000cd01', now() - interval '2 hours', now() - interval '1 hour'),
  ('00000000-0000-0000-0000-00000000cd07', '00000000-0000-0000-0000-00000000cd06', '00000000-0000-0000-0000-00000000cd02', 'activa', 100, 0, null, now() - interval '1 hour', now() + interval '1 hour');
insert into public.ordenes (id, subasta_id, producto_id, vendedor_id, comprador_id, monto, comision) values
  ('00000000-0000-0000-0000-00000000cd05', '00000000-0000-0000-0000-00000000cd04', '00000000-0000-0000-0000-00000000cd03', '00000000-0000-0000-0000-00000000cd02', '00000000-0000-0000-0000-00000000cd01', 120, 8.40);

insert into public.envios_config(vendedor_id, direccion_retiro, paga, retiro_en_persona)
values ('00000000-0000-0000-0000-00000000cd02', 'Calle Retiro 1', 'comprador', true);
insert into public.envios_franjas(vendedor_id, dia, desde, hasta)
select '00000000-0000-0000-0000-00000000cd02', d, 0, 24 from generate_series(1,7) d;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000cd01","role":"authenticated"}', true);
select is((select count(*)::int from public.usuarios), 1, 'existing authenticated session can read its own profile before restriction');
select is((select count(*)::int from public.ordenes), 1, 'the buyer can read an existing order before restriction');
reset role;
insert into moderacion.cuentas (usuario_id, estado) values ('00000000-0000-0000-0000-00000000cd01', 'en_revision');

-- The same claims are still set; nothing in the test refreshes or discards them.
set local role authenticated;
select is((select count(*)::int from public.usuarios), 0, 'the previously issued session loses access to the account profile');
select is_empty($$update public.usuarios set nombre_completo = 'Cambio bloqueado' returning id$$,
  'the previously issued session cannot write the account profile');
select is((select count(*)::int from public.perfiles_publicos), 0, 'a suspended session cannot use the owner-rights profiles view');
select is((select count(*)::int from public.ordenes), 0, 'a suspended buyer cannot read existing orders under the same claim');
select is(public.procesar_puja('00000000-0000-0000-0000-00000000cd07', '00000000-0000-0000-0000-00000000cd01', 130),
  '{"ok":false,"error":"Tu cuenta está suspendida."}'::jsonb, 'a stale claim cannot submit a bid through the privileged RPC');
select is(public.elegir_horario('00000000-0000-0000-0000-00000000cd05', 'pickup', null,
    (date_trunc('hour', now() at time zone 'America/La_Paz') + interval '5 hours') at time zone 'America/La_Paz')->>'codigo',
  'CUENTA_RESTRINGIDA', 'a stale claim cannot choose a delivery time through the privileged RPC');
select is(public.cambiar_horario('00000000-0000-0000-0000-00000000cd05',
    (date_trunc('hour', now() at time zone 'America/La_Paz') + interval '5 hours') at time zone 'America/La_Paz')->>'codigo',
  'CUENTA_RESTRINGIDA', 'a stale claim cannot change the delivery time through the privileged RPC');
reset role;
select is((select nombre_completo from public.usuarios where id = '00000000-0000-0000-0000-00000000cd01'), 'Perfil en Prueba', 'the rejected update preserves the stored profile');
select is((select count(*)::int from public.pujas where subasta_id = '00000000-0000-0000-0000-00000000cd07'), 0, 'suspension guards leave bid history unchanged');
select is((select count(*)::int from public.coordinacion_entrega where orden_id = '00000000-0000-0000-0000-00000000cd05'), 0, 'suspension guards create no coordination');
select is((select estado::text from public.ordenes where id = '00000000-0000-0000-0000-00000000cd05'), 'pendiente_coordinacion', 'suspension guards leave an existing order unchanged');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000cd02","role":"authenticated"}', true);
select is((select count(*)::int from public.usuarios), 1, 'another account can still read its own profile');
select is((select count(*)::int from public.ordenes), 1, 'the non-suspended seller keeps access to their order');
select is((select nombre_completo from public.perfiles_publicos where id = '00000000-0000-0000-0000-00000000cd01'), 'Perfil en Prueba', 'the non-suspended seller keeps access to counterparty metadata');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000cd01","role":"authenticated"}', true);
reset role;
delete from moderacion.cuentas where usuario_id = '00000000-0000-0000-0000-00000000cd01';
set local role authenticated;
select is((select nombre_completo from public.usuarios), 'Perfil en Prueba', 'clearing the restriction restores access without deleting the profile');
select is(public.elegir_horario('00000000-0000-0000-0000-00000000cd05', 'pickup', null,
    (date_trunc('hour', now() at time zone 'America/La_Paz') + interval '5 hours') at time zone 'America/La_Paz')->>'ok',
  'true', 'the cleared buyer can coordinate the preserved order');
reset role;

select * from finish();
rollback;
