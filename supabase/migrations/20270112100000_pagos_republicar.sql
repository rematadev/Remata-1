-- Un pago tardío no le saca el producto a quienes ya pujan, y lo devuelto se puede volver a publicar.

-- Igual que antes, salvo la condición de la subasta con pujas.
create or replace function moderacion.acreditar_pago(p_proveedor text, p_referencia text, p_monto numeric, p_moneda text)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_pago public.pagos%rowtype;
  v_reserva public.live_reservas%rowtype;
  v_orden public.ordenes%rowtype;
  v_item public.live_productos%rowtype;
  v_producto public.productos%rowtype;
  v_subasta public.subastas%rowtype;
  v_vende boolean := false;
  v_orden_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  select * into v_pago from public.pagos where referencia = p_referencia;
  if not found then return moderacion.error_live('PAGO_NO_ENCONTRADO', 'Pago no encontrado.'); end if;
  if v_pago.proveedor is distinct from p_proveedor or v_pago.monto is distinct from p_monto
     or v_pago.moneda is distinct from p_moneda then
    return moderacion.error_live('PAGO_NO_COINCIDE', 'El aviso no coincide con el pago.');
  end if;

  if v_pago.orden_id is not null then
    select * into v_orden from public.ordenes where id = v_pago.orden_id for update;
  else
    perform 1 from public.subastas where producto_id = v_pago.producto_id for update;
    select * into v_reserva from public.live_reservas where id = v_pago.live_reserva_id;
    if v_reserva.estado = 'abierta' then
      select * into v_reserva from public.live_reservas where id = v_pago.live_reserva_id for update;
    end if;
    if v_reserva.estado <> 'abierta' then
      -- Pago tardío: mismos candados y en el mismo orden que reservar_producto_live.
      perform moderacion.cerrar_reserva(id, 'vencida') from public.live_reservas
        where producto_id = v_pago.producto_id and estado = 'abierta' and vence_en <= clock_timestamp();
      perform 1 from public.lives where id = v_reserva.live_id for no key update;
      select * into v_item from public.live_productos where id = v_reserva.live_producto_id for update;
      select * into v_producto from public.productos where id = v_pago.producto_id for update;
      select * into v_subasta from public.subastas where producto_id = v_pago.producto_id for update;
      select * into v_reserva from public.live_reservas where id = v_pago.live_reserva_id for update;
    end if;
  end if;

  select * into v_pago from public.pagos where id = v_pago.id for update;
  if v_pago.estado in ('pagado', 'a_devolver', 'devuelto') then
    select id into v_orden_id from public.ordenes
     where v_pago.estado = 'pagado' and (id = v_pago.orden_id or live_reserva_id = v_pago.live_reserva_id);
    return jsonb_strip_nulls(jsonb_build_object('ok', true, 'estado', v_pago.estado, 'orden_id', v_orden_id));
  end if;

  if v_pago.orden_id is not null then
    v_vende := v_orden.estado = 'pago_pendiente';
  elsif v_reserva.estado = 'abierta' then
    v_vende := true;
  else
    -- Se lo queda quien pagó solo si nadie más lo compró, lo reservó ni está pujando por él.
    v_vende := v_reserva.estado <> 'pagada'
      and v_item.estado = 'disponible'
      and v_producto.estado in ('borrador', 'activo_precio_fijo', 'en_subasta')
      and not exists (select 1 from public.live_reservas
                       where producto_id = v_pago.producto_id and estado in ('abierta', 'pagada'))
      and not exists (select 1 from public.ordenes
                       where producto_id = v_pago.producto_id and estado <> 'cancelada')
      and not exists (select 1 from moderacion.resultados_en_revision
                       where producto_id = v_pago.producto_id and resuelto_en is null)
      and not exists (select 1 from moderacion.cuentas
                       where usuario_id in (v_pago.comprador_id, v_pago.vendedor_id))
      -- Subasta con pujas: sigue para quienes pujaron, también si ya terminó con ganador y el cron no la cerró.
      and not coalesce(v_subasta.estado = 'activa' and v_subasta.ganador_id is not null and v_subasta.total_pujas > 0
        and (v_subasta.finaliza_en > clock_timestamp()
          or v_subasta.precio_reserva is null or v_subasta.precio_actual >= v_subasta.precio_reserva), false);
    if v_vende then
      -- Se cancela la subasta vigente hoy, no la que pausó la reserva (pudo haber terminado).
      update public.live_reservas
         set subasta_id = case when v_subasta.estado in ('activa', 'programada') then v_subasta.id end
       where id = v_reserva.id;
      update public.live_productos set comprador_nombre = moderacion.nombre_corto(v_pago.comprador_id)
       where id = v_reserva.live_producto_id;
    end if;
  end if;

  update public.pagos
     set estado = (case when v_vende then 'pagado' else 'a_devolver' end)::public.estado_pago,
         pagado_en = clock_timestamp()
   where id = v_pago.id
  returning * into v_pago;

  if v_vende and v_pago.orden_id is not null then
    update public.ordenes set estado = 'pago_confirmado' where id = v_pago.orden_id;
    update public.pagos set estado = 'anulado' where orden_id = v_pago.orden_id and estado = 'pendiente';
    v_orden_id := v_pago.orden_id;
  elsif v_vende then
    v_orden_id := moderacion.cerrar_venta_reserva(v_pago.live_reserva_id);
  end if;

  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'estado', v_pago.estado, 'orden_id', v_orden_id));
end;
$$;

-- La venta devuelta queda como estaba: se publica una copia, porque un producto admite una sola subasta.
alter table public.cobros add column republicado_id uuid references public.productos(id) on delete set null;

create function public.republicar_devuelto(p_orden_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_cobro public.cobros%rowtype;
  v_producto public.productos%rowtype;
  v_nuevo uuid;
begin
  if v_error is not null then return v_error; end if;
  select * into v_cobro from public.cobros where orden_id = p_orden_id and vendedor_id = v_usuario for update;
  if not found then return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Venta no encontrada.'); end if;
  if v_cobro.estado <> 'devuelto' then
    return moderacion.error_live('VENTA_NO_DEVUELTA', 'Solo podés volver a publicar un producto devuelto.');
  end if;
  if v_cobro.republicado_id is not null then
    return jsonb_build_object('ok', true, 'producto_id', v_cobro.republicado_id);
  end if;

  select p.* into v_producto from public.productos p join public.ordenes o on o.producto_id = p.id where o.id = p_orden_id;
  -- Lo que Remata retiró no vuelve por esta vía.
  if not moderacion.sin_pausa(v_producto.id, null) then
    return moderacion.error_live('PRODUCTO_NO_DISPONIBLE', 'Este producto ya no se puede publicar.');
  end if;

  insert into public.productos (tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, descripcion, condicion, precio_base, moneda, fotos)
  values ((select id from public.tiendas where usuario_id = v_usuario), v_usuario, v_producto.categoria_id, v_producto.subcategoria_id,
    v_producto.titulo, v_producto.descripcion, v_producto.condicion, v_producto.precio_base, v_producto.moneda, v_producto.fotos)
  returning id into v_nuevo;
  update public.cobros set republicado_id = v_nuevo where orden_id = p_orden_id;
  return jsonb_build_object('ok', true, 'producto_id', v_nuevo);
end;
$$;

revoke all on function public.republicar_devuelto(uuid) from public, anon, authenticated, service_role;
grant execute on function public.republicar_devuelto(uuid) to authenticated;
