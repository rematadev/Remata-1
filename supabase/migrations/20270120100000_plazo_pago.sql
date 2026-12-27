-- El ganador de una subasta tiene 24 horas para pagar: si no, la orden se cancela sola.
-- Orden de candados, como en el cobro: moderación, orden, cobro, pago.

alter table public.ordenes
  add column vence_pago_en timestamptz,
  add column cancelada_en timestamptz,
  add column motivo_cancelacion text check (motivo_cancelacion in ('sin_pago')),
  add column republicado_id uuid references public.productos (id) on delete set null;
create index ordenes_vence_pago_idx on public.ordenes (vence_pago_en)
  where vence_pago_en is not null and estado in ('pendiente_coordinacion', 'coordinando', 'pago_pendiente');

-- Sin proveedor de pagos no hay plazo, y esas órdenes no lo reciben nunca.
create function moderacion.fijar_plazo_pago() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.vence_pago_en := case when moderacion.proveedor_pagos() is not null
                            then clock_timestamp() + interval '24 hours' end;
  return new;
end;
$$;
create trigger fijar_plazo_pago before insert on public.ordenes
for each row when (new.subasta_id is not null) execute function moderacion.fijar_plazo_pago();

create function moderacion.cancelar_impagas() returns integer
language plpgsql set search_path = '' as $$
declare
  v_candidata uuid;
  v_canceladas integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  -- Con los pagos apagados los plazos que corrían se borran.
  if moderacion.proveedor_pagos() is null then
    update public.ordenes set vence_pago_en = null
     where id in (select o.id from public.ordenes o
                   where o.vence_pago_en is not null
                     and o.estado in ('pendiente_coordinacion', 'coordinando', 'pago_pendiente')
                     and not moderacion.compra_pagada(o.id)
                     for update skip locked);
    return 0;
  end if;

  for v_candidata in
    select id from public.ordenes
     where vence_pago_en <= clock_timestamp() and estado in ('pendiente_coordinacion', 'coordinando', 'pago_pendiente')
     order by vence_pago_en
  loop
    begin
      perform 1 from public.ordenes
       where id = v_candidata and vence_pago_en <= clock_timestamp()
         and estado in ('pendiente_coordinacion', 'coordinando', 'pago_pendiente')
         for update skip locked;
      if not found then continue; end if;
      -- Con la orden bloqueada: ya no entra un pago ni nace otro QR.
      if moderacion.compra_pagada(v_candidata) or exists (
        select 1 from public.pagos
         where orden_id = v_candidata and estado = 'pendiente' and vence_en > clock_timestamp()
      ) then
        continue;
      end if;
      update public.pagos set estado = 'vencido' where orden_id = v_candidata and estado = 'pendiente';
      update public.ordenes
         set estado = 'cancelada', cancelada_en = clock_timestamp(), motivo_cancelacion = 'sin_pago'
       where id = v_candidata;
      v_canceladas := v_canceladas + 1;
    exception when others then
      raise warning 'cancelar_impagas: orden % no se pudo cancelar: % (SQLSTATE %)',
        v_candidata, sqlerrm, sqlstate;
    end;
  end loop;
  return v_canceladas;
end;
$$;

-- Igual que en entrega_whatsapp, más el plazo.
create or replace function public.crear_pago_orden(p_orden_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_orden public.ordenes%rowtype;
  v_pago public.pagos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if moderacion.proveedor_pagos() is null then
    return moderacion.error_live('PAGO_NO_DISPONIBLE', 'El pago con QR no está disponible.');
  end if;
  select * into v_orden from public.ordenes where id = p_orden_id and comprador_id = (select auth.uid()) for update;
  if not found then return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.'); end if;
  if v_orden.motivo_cancelacion = 'sin_pago' then
    return moderacion.error_live('PLAZO_VENCIDO', 'El plazo para pagar ya venció.');
  end if;
  if v_orden.subasta_id is null or v_orden.estado not in ('pendiente_coordinacion', 'coordinando', 'pago_pendiente')
     or moderacion.compra_pagada(p_orden_id) then
    return moderacion.error_live('ORDEN_NO_PAGABLE', 'Esta orden no está para pagar.');
  end if;

  update public.pagos set estado = 'vencido'
   where orden_id = p_orden_id and estado = 'pendiente' and vence_en <= clock_timestamp();
  select * into v_pago from public.pagos where orden_id = p_orden_id and estado = 'pendiente';
  if not found then
    -- Vencido el plazo no sale otro QR, aunque la tarea todavía no haya cancelado.
    if v_orden.vence_pago_en <= clock_timestamp() then
      return moderacion.error_live('PLAZO_VENCIDO', 'El plazo para pagar ya venció.');
    end if;
    v_pago := moderacion.nuevo_pago(null, v_orden.id, v_orden.comprador_id, v_orden.vendedor_id,
      v_orden.producto_id, v_orden.monto, v_orden.moneda, clock_timestamp() + interval '15 minutes');
  end if;
  return moderacion.respuesta_pago(v_pago);
end;
$$;

-- Igual que antes, más la orden cancelada por falta de pago, que no tiene cobro.
create or replace function public.republicar_devuelto(p_orden_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_orden public.ordenes%rowtype;
  v_cobro public.cobros%rowtype;
  v_producto public.productos%rowtype;
  v_impaga boolean;
  v_nuevo uuid;
begin
  if v_error is not null then return v_error; end if;
  select * into v_orden from public.ordenes where id = p_orden_id and vendedor_id = v_usuario for update;
  if not found then return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Venta no encontrada.'); end if;
  v_impaga := v_orden.subasta_id is not null and v_orden.motivo_cancelacion is not distinct from 'sin_pago';
  if v_impaga then
    v_nuevo := v_orden.republicado_id;
  else
    select * into v_cobro from public.cobros where orden_id = p_orden_id for update;
    if not found then return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Venta no encontrada.'); end if;
    if v_cobro.estado <> 'devuelto' then
      return moderacion.error_live('VENTA_NO_DEVUELTA', 'Solo podés volver a publicar un producto devuelto.');
    end if;
    v_nuevo := v_cobro.republicado_id;
  end if;
  if v_nuevo is not null then
    return jsonb_build_object('ok', true, 'producto_id', v_nuevo);
  end if;

  select * into v_producto from public.productos where id = v_orden.producto_id;
  -- Lo que Remata retiró no vuelve por esta vía.
  if not moderacion.sin_pausa(v_producto.id, null) then
    return moderacion.error_live('PRODUCTO_NO_DISPONIBLE', 'Este producto ya no se puede publicar.');
  end if;

  insert into public.productos (tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, descripcion, condicion, precio_base, moneda, fotos)
  values ((select id from public.tiendas where usuario_id = v_usuario), v_usuario, v_producto.categoria_id, v_producto.subcategoria_id,
    v_producto.titulo, v_producto.descripcion, v_producto.condicion, v_producto.precio_base, v_producto.moneda, v_producto.fotos)
  returning id into v_nuevo;
  if v_impaga then
    update public.ordenes set republicado_id = v_nuevo where id = p_orden_id;
  else
    update public.cobros set republicado_id = v_nuevo where orden_id = p_orden_id;
  end if;
  return jsonb_build_object('ok', true, 'producto_id', v_nuevo);
end;
$$;

-- Igual que antes, sin contar las subastas cuya orden se canceló por falta de pago.
-- El cast a text es necesario: sin él la función fallaba siempre.
create or replace function public.obtener_reputacion(p_usuario_id uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_promedio numeric;
  v_total_calificaciones int;
  v_total_ventas int;
  v_total_compras int;
  v_disputas int;
  v_insignia text;
  v_es_verificado boolean;
  v_recientes json;
begin
  -- Promedio y total de calificaciones recibidas
  select
    coalesce(round(avg(puntaje)::numeric, 1), 0),
    count(*)
  into v_promedio, v_total_calificaciones
  from public.calificaciones
  where destinatario_id = p_usuario_id;

  -- Total ventas = subastas finalizadas como vendedor
  select count(*)
  into v_total_ventas
  from public.subastas s
  where vendedor_id = p_usuario_id
    and estado = 'finalizada'
    and not exists (select 1 from public.ordenes o
                     where o.subasta_id = s.id and o.motivo_cancelacion = 'sin_pago');

  -- Total compras = subastas ganadas como comprador
  select count(*)
  into v_total_compras
  from public.subastas s
  where ganador_id = p_usuario_id
    and estado = 'finalizada'
    and not exists (select 1 from public.ordenes o
                     where o.subasta_id = s.id and o.motivo_cancelacion = 'sin_pago');

  -- Disputas (placeholder — siempre 0 hasta que exista sistema de disputas)
  v_disputas := 0;

  -- Insignia por ventas
  v_insignia := case
    when v_total_ventas >= 100 then 'elite'
    when v_total_ventas >= 50  then 'premium'
    when v_total_ventas >= 20  then 'destacado'
    when v_total_ventas >= 5   then 'activo'
    else 'nuevo'
  end;

  -- Verificación automática: 5+ ventas, 0 disputas, rating >= 4.0
  v_es_verificado := (
    v_total_ventas >= 5
    and v_disputas = 0
    and (v_total_calificaciones = 0 or v_promedio >= 4.0)
  );

  -- Últimas 8 calificaciones con datos del autor y del producto
  select coalesce(json_agg(row_to_json(r)), '[]'::json)
  into v_recientes
  from (
    select
      c.id,
      c.orden_id,
      c.autor_id,
      u.nombre_completo as autor_nombre,
      c.destinatario_id,
      c.puntaje,
      c.comentario,
      -- Buscar título del producto vía la subasta
      coalesce(
        (select p.titulo from public.productos p
         join public.subastas s on s.producto_id = p.id
         where s.id::text = c.orden_id
         limit 1),
        'Producto'
      ) as producto_titulo,
      c.created_at as creada_en
    from public.calificaciones c
    join public.usuarios u on u.id = c.autor_id
    where c.destinatario_id = p_usuario_id
    order by c.created_at desc
    limit 8
  ) r;

  return json_build_object(
    'usuarioId', p_usuario_id,
    'promedioCalificacion', case when v_total_calificaciones = 0 then null else v_promedio end,
    'totalCalificaciones', v_total_calificaciones,
    'totalVentas', v_total_ventas,
    'totalCompras', v_total_compras,
    'insignia', v_insignia,
    'esVerificado', v_es_verificado,
    'calificacionesRecientes', v_recientes
  );
end;
$$;

-- calificaciones.orden_id es texto con el id de la subasta. Definer: también frena a quien no lee la orden.
create function moderacion.cancelada_sin_pago(p_orden_id text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ordenes o
     where o.motivo_cancelacion = 'sin_pago'
       -- Todas las formas de escribir un uuid: mayúsculas, con llaves o sin guiones.
       and translate(lower(p_orden_id), '{}-', '') in
           (replace(o.subasta_id::text, '-', ''), replace(o.id::text, '-', '')));
$$;
alter policy calificaciones_insert_autor on public.calificaciones
  with check ((select auth.uid()) = autor_id and not moderacion.cancelada_sin_pago(orden_id));

revoke all on function moderacion.fijar_plazo_pago(), moderacion.cancelar_impagas(),
  moderacion.cancelada_sin_pago(text) from public, anon, authenticated, service_role;
grant execute on function moderacion.cancelada_sin_pago(text) to anon, authenticated, service_role;
revoke all on function public.crear_pago_orden(uuid), public.republicar_devuelto(uuid),
  public.obtener_reputacion(uuid) from public, anon, authenticated, service_role;
grant execute on function public.crear_pago_orden(uuid) to authenticated, service_role;
grant execute on function public.republicar_devuelto(uuid) to authenticated;
grant execute on function public.obtener_reputacion(uuid) to anon, authenticated, service_role;

select cron.schedule('cancelar-impagas', '* * * * *', $$select moderacion.cancelar_impagas()$$);
