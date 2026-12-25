-- El moderador con permiso de Productos también decide qué sale en pantalla.
-- `tomar_live_productos` toma el live y vuelve a mirar el permiso con el candado puesto.

CREATE OR REPLACE FUNCTION public.mostrar_producto_live(p_live_id uuid, p_live_producto_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_item public.live_productos%rowtype;
  v_estado_producto public.estado_producto;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.tomar_live_productos(p_live_id);
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  if p_live_producto_id is not distinct from v_live.producto_mostrado_id then
    return jsonb_build_object('ok', true);
  end if;
  if p_live_producto_id is not null then
    select * into v_item from public.live_productos where id = p_live_producto_id and live_id = p_live_id for update;
    if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
    if v_item.quitado_en is not null then return moderacion.error_producto_quitado_live(); end if;
    select estado into v_estado_producto from public.productos where id = v_item.producto_id for share;
    if v_item.estado = 'vendido' or v_estado_producto in ('vendido', 'vendido_externamente') then
      return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
    end if;
    if v_item.estado = 'reservado' or v_estado_producto = 'reservado' then
      return moderacion.error_live('PRODUCTO_RESERVADO', 'No podés mostrar un producto reservado.');
    end if;
    if v_live.estado = 'en_vivo' then perform moderacion.marcar_salida_live(p_live_producto_id); end if;
  end if;
  update public.lives set producto_mostrado_id = p_live_producto_id where id = p_live_id;
  perform moderacion.registrar_actividad_live(p_live_id,
    case when p_live_producto_id is null then 'producto_ocultado' else 'producto_mostrado' end,
    coalesce(p_live_producto_id, v_live.producto_mostrado_id));
  return jsonb_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.pasar_siguiente_live(p_live_id uuid, p_desde uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_siguiente uuid;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.tomar_live_productos(p_live_id);
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado <> 'en_vivo' then return moderacion.error_live('LIVE_NO_ACTIVO', 'El live no está al aire.'); end if;

  if p_desde is distinct from v_live.producto_mostrado_id then
    return jsonb_build_object('ok', true, 'live_producto_id', v_live.producto_mostrado_id);
  end if;
  v_siguiente := moderacion.siguiente_producto_live(p_live_id, v_live.producto_mostrado_id, true);
  perform moderacion.marcar_salida_live(v_siguiente);
  if v_siguiente is distinct from v_live.producto_mostrado_id then
    update public.lives set producto_mostrado_id = v_siguiente where id = p_live_id;
    perform moderacion.registrar_actividad_live(p_live_id,
      case when v_siguiente is null then 'producto_ocultado' else 'producto_mostrado' end,
      coalesce(v_siguiente, v_live.producto_mostrado_id));
  end if;
  return jsonb_build_object('ok', true, 'live_producto_id', v_siguiente);
end;
$function$;
