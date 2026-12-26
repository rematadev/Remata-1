-- La descripción se puede dejar vacía también al editar, igual que al cargar un producto en el live.
-- Lo ya publicado en Remata la necesita: ahí no se puede borrar.
create or replace function public.editar_producto_live(p_live_producto_id uuid, p_precio numeric, p_descripcion text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_descripcion text := regexp_replace(coalesce(p_descripcion, ''), '^\s+|\s+$', '', 'g');
begin
  if v_error is not null then return v_error; end if;
  if v_descripcion <> '' and char_length(v_descripcion) not between 10 and 2000 then
    return moderacion.error_live('DESCRIPCION_INVALIDA', 'La descripción tiene que tener entre 10 y 2000 caracteres.');
  end if;
  return moderacion.editar_producto_live(p_live_producto_id, p_precio, v_descripcion);
end;
$$;

create or replace function moderacion.editar_producto_live(p_live_producto_id uuid, p_precio numeric, p_descripcion text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_item public.live_productos%rowtype;
  v_live public.lives%rowtype;
  v_estado_producto public.estado_producto;
  v_precio numeric := round(p_precio, 2);
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.live_de_producto_propio(p_live_producto_id);
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  select * into v_item from public.live_productos where id = p_live_producto_id for update;
  if v_item.quitado_en is not null then return moderacion.error_producto_quitado_live(); end if;
  select estado into v_estado_producto from public.productos where id = v_item.producto_id for update;
  if v_item.estado = 'vendido' or v_estado_producto in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_item.estado = 'reservado' or v_estado_producto = 'reservado' then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'No podés cambiar el precio mientras está reservado.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 9999999999.99 then
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if v_precio <= moderacion.puja_mas_alta(v_item.producto_id) then
    return moderacion.error_live('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.');
  end if;
  if p_descripcion = '' and v_estado_producto <> 'borrador' then
    return moderacion.error_live('DESCRIPCION_INVALIDA', 'Este producto está publicado en Remata: necesita una descripción.');
  end if;
  update public.live_productos set precio = v_precio where id = v_item.id;
  if p_descripcion is not null then
    update public.productos set descripcion = p_descripcion where id = v_item.producto_id;
  end if;
  perform moderacion.registrar_actividad_live(v_live.id,
    case when p_descripcion is null then 'producto_precio' else 'producto_editado' end, v_item.id);
  return jsonb_build_object('ok', true, 'precio', v_precio);
end;
$function$;
