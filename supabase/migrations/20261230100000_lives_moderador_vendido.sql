-- T7: un moderador con "Marcar vendido" confirma el pago de una reserva de SU live.
-- La orden, la comisión y el cobro no cambian: siguen a nombre del vendedor.

-- El permiso se mira dos veces: antes, para no bloquear filas por una llamada ajena; y después de
-- tomar el live, que es el candado que usan quitar_moderador_live y cambiar_permisos_moderador_live.
-- Orden de candados: subasta, reserva, live. Es el mismo de cerrar_reserva, que puede correr acá.
create or replace function moderacion.tomar_reserva(p_reserva_id uuid, p_como_vendedor boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_usuario uuid := (select auth.uid());
  v_reserva public.live_reservas%rowtype;
begin
  select * into v_reserva from public.live_reservas r
   where r.id = p_reserva_id
     and case when p_como_vendedor
              then r.vendedor_id = v_usuario
                or (r.comprador_id <> v_usuario and moderacion.permiso_live(r.live_id, 'vendido'))
              else r.comprador_id = v_usuario end;
  if not found then
    return moderacion.error_live('RESERVA_NO_ENCONTRADA', 'Reserva no encontrada.');
  end if;
  perform 1 from public.subastas where id = v_reserva.subasta_id for update;
  select * into v_reserva from public.live_reservas where id = p_reserva_id for update;
  if p_como_vendedor and v_reserva.vendedor_id <> v_usuario then
    perform 1 from public.lives where id = v_reserva.live_id for no key update;
    if not moderacion.permiso_live(v_reserva.live_id, 'vendido') then
      return moderacion.error_live('RESERVA_NO_ENCONTRADA', 'Reserva no encontrada.');
    end if;
  end if;
  if v_reserva.estado = 'vencida' then
    return moderacion.error_live('RESERVA_VENCIDA', 'La reserva venció.');
  end if;
  if v_reserva.estado <> 'abierta' then
    return moderacion.error_live('RESERVA_CERRADA', 'La reserva ya está cerrada.');
  end if;
  if v_reserva.vence_en <= clock_timestamp() then
    perform moderacion.cerrar_reserva(p_reserva_id, 'vencida');
    return moderacion.error_live('RESERVA_VENCIDA', 'La reserva venció.');
  end if;
  return null;
end;
$$;

-- Igual que antes, más el registro de quién confirmó. El moderador no recibe el id de la orden.
create or replace function public.confirmar_pago_reserva(p_reserva_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_reserva public.live_reservas%rowtype;
  v_orden_id uuid;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_reserva(p_reserva_id, true);
  if v_error is not null then return v_error; end if;

  update public.live_reservas set estado = 'pagada', resuelta_en = clock_timestamp()
   where id = p_reserva_id returning * into v_reserva;

  update public.subastas
     set estado = 'cancelada', finalizada_real_en = clock_timestamp(), ganador_id = null
   where id = v_reserva.subasta_id;
  update public.live_productos set estado = 'vendido', vence_en = null where id = v_reserva.live_producto_id;
  update public.productos set estado = 'vendido' where id = v_reserva.producto_id;

  insert into public.avisos_postores (usuario_id, subasta_id, producto_id, mensaje)
  select distinct pu.comprador_id, v_reserva.subasta_id, v_reserva.producto_id,
         format('La subasta de "%s" se canceló porque el producto se vendió en un live.', pr.titulo)
    from public.pujas pu
    join public.productos pr on pr.id = v_reserva.producto_id
   where pu.subasta_id = v_reserva.subasta_id and pu.comprador_id <> v_reserva.comprador_id;

  insert into public.ordenes (live_reserva_id, producto_id, vendedor_id, comprador_id, monto, comision, moneda)
  values (v_reserva.id, v_reserva.producto_id, v_reserva.vendedor_id, v_reserva.comprador_id,
          v_reserva.precio, public.calcular_comision(v_reserva.precio), v_reserva.moneda)
  returning id into v_orden_id;

  perform moderacion.registrar_actividad_live(v_reserva.live_id, 'producto_vendido', v_reserva.live_producto_id);

  if v_reserva.vendedor_id <> (select auth.uid()) then return jsonb_build_object('ok', true); end if;
  return jsonb_build_object('ok', true, 'orden_id', v_orden_id);
end;
$$;

-- Lo mínimo para reconocer un pago: producto, precio, nombre corto y si avisó que pagó.
-- Sin teléfono, sin id del comprador y sin datos de la orden. La tabla sigue cerrada al moderador.
create function public.listar_pagos_moderacion_live(p_live_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_pagos jsonb;
begin
  if not public.mi_cuenta_remata_habilitada() then
    if auth.uid() is null then return moderacion.error_live('SIN_SESION', 'Necesitás iniciar sesión.'); end if;
    return moderacion.error_live('CUENTA_RESTRINGIDA', 'Tu cuenta está suspendida.');
  end if;
  if not moderacion.permiso_live(p_live_id, 'vendido') then
    return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('reserva_id', r.id, 'live_producto_id', lp.id, 'titulo', p.titulo,
    'foto', p.fotos[1], 'precio', r.precio, 'moneda', r.moneda, 'comprador_nombre', lp.comprador_nombre,
    'vendido', r.estado = 'pagada', 'pago_reportado_en', r.pago_reportado_en, 'vence_en', r.vence_en)
    order by r.estado = 'pagada', r.pago_reportado_en is null, r.created_at, r.id), '[]'::jsonb)
  into v_pagos
  from public.live_reservas r
  join public.live_productos lp on lp.id = r.live_producto_id
  join public.productos p on p.id = r.producto_id
   where r.live_id = p_live_id
     and (r.estado = 'pagada' or (r.estado = 'abierta' and r.vence_en > clock_timestamp()));
  return jsonb_build_object('ok', true, 'pagos', v_pagos);
end;
$$;
revoke all on function public.listar_pagos_moderacion_live(uuid) from public, anon, authenticated, service_role;
grant execute on function public.listar_pagos_moderacion_live(uuid) to authenticated;
