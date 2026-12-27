-- "Envío gratis": quién lo ofrece, sin exponer la configuración, y que se respete después de la compra.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.slot(h int) returns timestamptz language sql
as $$ select (date_trunc('hour', now() at time zone 'America/La_Paz') + make_interval(hours => h)) at time zone 'America/La_Paz' $$;
create function pg_temp.configurar(n int, paga text, franjas boolean default true) returns void language sql security definer as $$
  insert into public.envios_config(vendedor_id, direccion_retiro, paga, retiro_en_persona) values (pg_temp.uid(n), 'Calle secreta 1', paga, true)
  on conflict (vendedor_id) do update set paga = excluded.paga;
  delete from public.envios_franjas where vendedor_id = pg_temp.uid(n);
  insert into public.envios_franjas(vendedor_id, dia, desde, hasta) select pg_temp.uid(n), d, 0, 24 from generate_series(1,7) d where franjas;
$$;
create function pg_temp.crear_orden(k int, vendedor int default 6601, pedido boolean default false) returns void
language sql security definer as $$
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(5500+k), pg_temp.uid(vendedor), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
  values (pg_temp.uid(5700+k), pg_temp.uid(5500+k), pg_temp.uid(vendedor), 'finalizada', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 day');
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado,envio_gratis)
  values (pg_temp.uid(5300+k), pg_temp.uid(5700+k), pg_temp.uid(5500+k), pg_temp.uid(vendedor), pg_temp.uid(6602), 100, 7, 'pendiente_coordinacion', pedido);
$$;
create function pg_temp.gratis(k int) returns boolean language sql security definer
as $$ select envio_gratis from public.ordenes where id = pg_temp.uid(5300+k) $$;
create function pg_temp.paga(k int) returns text language plpgsql as $$
begin
  perform pg_temp.como(6602);
  return public.horarios_disponibles(pg_temp.uid(5300+k))->>'paga';
end $$;
create function pg_temp.elegir(k int, modalidad public.modalidad_entrega default 'delivery') returns text language plpgsql as $$
begin
  perform pg_temp.como(6602);
  return public.elegir_horario(pg_temp.uid(5300+k), modalidad, 'Calle 1', pg_temp.slot(5))->>'ok';
end $$;
create function pg_temp.guardado(k int) returns text language sql security definer
as $$ select coalesce(paga_envio, '-') from public.coordinacion_entrega where orden_id = pg_temp.uid(5300+k) $$;
-- Un viaje que ya salió y falló, con el horario liberado.
create function pg_temp.fallido(k int, falto text) returns void language sql security definer as $$
  insert into public.envios(orden_id, horario, paga, estado, costo, falto, costo_en, aprobado_en, pedido_en, cerrado_en)
  values (pg_temp.uid(5300+k), now() - interval '1 hour', 'vendedor', 'fallido', null, falto, null, null, now() - interval '1 hour', now());
$$;
create function pg_temp.ofrecen(variadic n int[]) returns text language sql as $$
  select coalesce(string_agg(right(v::text, 4), ',' order by v), '-')
    from public.vendedores_envio_gratis((select array_agg(pg_temp.uid(x)) from unnest(n) x)) v $$;

insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(6601,6606) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7620' || n, 'Nombre Apellido' from generate_series(6601,6606) n;
select pg_temp.configurar(6601, 'vendedor');
select pg_temp.configurar(6603, 'comprador');
select pg_temp.configurar(6604, 'vendedor', false);
select pg_temp.configurar(6605, 'vendedor');
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(6605), 'en_revision');

-- Quién lo ofrece
set local role anon;
select pg_temp.como(null);
select is(pg_temp.ofrecen(6601,6603,6604,6605,6606), '6601',
  'sin sesión: solo quien paga y tiene horarios; no quien cobra el envío, no tiene horarios, está restringido o no configuró');
select is(pg_temp.ofrecen(6601,6601), '6601', 'sin repetir');
select is((select count(*)::int from public.vendedores_envio_gratis('{}')), 0, 'lista vacía');
select is((select count(*)::int from public.vendedores_envio_gratis(null)), 0, 'null');
select is((select count(*)::int from public.vendedores_envio_gratis(array[null, pg_temp.uid(6601)]::uuid[])), 1, 'ignora un id null');
select is((select count(*)::int from public.vendedores_envio_gratis(array_fill(pg_temp.uid(6601), array[200]))), 1, '200 entra');
select is((select count(*)::int from public.vendedores_envio_gratis(array_fill(pg_temp.uid(6601), array[201]))), 0, 'más de 200 no');
reset role;
set local role authenticated;
select pg_temp.como(6602);
select is(pg_temp.ofrecen(6601,6603), '6601', 'con sesión, igual');
select is((select count(*)::int from public.envios_config), 0, 'la configuración sigue privada');
select throws_ok($$ select moderacion.ofrece_envio_gratis(pg_temp.uid(6601)) $$, '42501', null, 'la interna no se llama desde afuera');
reset role;

-- Se fija al crear la orden, no lo decide quien inserta
select pg_temp.crear_orden(1), pg_temp.crear_orden(2), pg_temp.crear_orden(3), pg_temp.crear_orden(4), pg_temp.crear_orden(5);
select pg_temp.crear_orden(6, 6603, true), pg_temp.crear_orden(7, 6603);
select is(pg_temp.gratis(1), true, 'compra con envío gratis');
select is(pg_temp.gratis(6), false, 'el valor que llega en el insert no cuenta');

-- Quien vende cambia su configuración después
select pg_temp.configurar(6601, 'comprador');
select pg_temp.configurar(6603, 'vendedor');
select is(pg_temp.gratis(1), true, 'cambiar la configuración no toca la compra');
set local role authenticated;
select is(pg_temp.paga(1), 'vendedor', 'lo ofrecido se cumple: al elegir ve envío gratis');
select is(pg_temp.elegir(1), 'true', 'elige');
select is(pg_temp.guardado(1), 'vendedor', 'y queda a cargo de quien vende');
select is(pg_temp.paga(7), 'vendedor', 'sin envío gratis al comprar, manda la configuración del momento');
select is(pg_temp.elegir(7), 'true', 'elige');
select is(pg_temp.guardado(7), 'vendedor', 'y la guarda');
select is(pg_temp.elegir(2, 'pickup'), 'true', 'retira en persona');
select is(pg_temp.guardado(2), '-', 'sin envío que pagar');
reset role;

-- Un viaje fallido tiene prioridad
select pg_temp.fallido(3, 'comprador'), pg_temp.fallido(4, 'vendedor');
set local role authenticated;
select is(pg_temp.paga(3), 'comprador', 'faltó quien compra: paga el próximo aunque fuera gratis');
select is(pg_temp.elegir(3), 'true', 'elige de nuevo');
select is(pg_temp.guardado(3), 'comprador', 'y queda a su cargo');
select is(pg_temp.paga(4), 'vendedor', 'faltó quien vende: paga quien vende');
select is(pg_temp.paga(5), 'vendedor', 'sin viajes: gratis');
-- Nadie lo cambia a mano
select pg_temp.como(6601);
update public.ordenes set envio_gratis = false where id = pg_temp.uid(5305);
reset role;
select is(pg_temp.gratis(5), true, 'quien vende no puede sacarlo');

select * from finish();
rollback;
