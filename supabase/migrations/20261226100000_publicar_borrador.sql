-- Publicar un borrador (p. ej. carga rápida de un live que no se vendió) como subasta.
-- Orden de candados: moderación, subasta, live, producto en vivo, producto. Acá la subasta todavía no existe.

create function public.publicar_borrador(
  p_producto_id uuid, p_titulo text, p_descripcion text, p_categoria_id text, p_subcategoria_id text,
  p_condicion text, p_precio numeric, p_incremento numeric, p_duracion text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_titulo text := regexp_replace(coalesce(p_titulo, ''), '^\s+|\s+$', '', 'g');
  v_descripcion text := regexp_replace(coalesce(p_descripcion, ''), '^\s+|\s+$', '', 'g');
  v_precio numeric := round(p_precio, 2);
  v_duracion interval := case p_duracion
    when '1h' then interval '1 hour' when '3h' then interval '3 hours' when '6h' then interval '6 hours'
    when '12h' then interval '12 hours' when '1d' then interval '24 hours' when '3d' then interval '72 hours'
    when '7d' then interval '168 hours' end;
  v_producto public.productos%rowtype;
  v_ahora timestamptz;
  v_subasta_id uuid;
begin
  if v_error is not null then return v_error; end if;

  -- Los mismos límites que el formulario de publicar.
  if char_length(v_titulo) not between 5 and 120 then
    return moderacion.error_live('TITULO_INVALIDO', 'El título tiene que tener entre 5 y 120 caracteres.');
  end if;
  if char_length(v_descripcion) not between 10 and 2000 then
    return moderacion.error_live('DESCRIPCION_INVALIDA', 'La descripción tiene que tener entre 10 y 2000 caracteres.');
  end if;
  if not exists (
    select 1 from public.subcategorias where id = p_subcategoria_id and categoria_id = p_categoria_id
  ) then
    return moderacion.error_live('CATEGORIA_INVALIDA', 'Elegí una categoría y una subcategoría que correspondan.');
  end if;
  if p_condicion is null
     or p_condicion <> all (pg_catalog.enum_range(null::public.condicion_producto)::text[]) then
    return moderacion.error_live('CONDICION_INVALIDA', 'Elegí la condición del producto.');
  end if;
  -- NaN ordena por encima de cualquier número: lo frena el tope.
  if v_precio is null or v_precio < 1 or v_precio > 999999 then
    return moderacion.error_live('PRECIO_INVALIDO', 'El precio base tiene que estar entre Bs 1 y Bs 999.999.');
  end if;
  if p_incremento is null or p_incremento < 10 or p_incremento > 10000 or p_incremento % 10 <> 0 then
    return moderacion.error_live('INCREMENTO_INVALIDO', 'El incremento tiene que ser un múltiplo de Bs 10, hasta Bs 10.000.');
  end if;
  if v_duracion is null then
    return moderacion.error_live('DURACION_INVALIDA', 'Elegí la duración de la subasta.');
  end if;

  perform 1 from public.lives l
    where exists (select 1 from public.live_productos lp where lp.live_id = l.id and lp.producto_id = p_producto_id)
      and l.vendedor_id = v_usuario
    order by l.id for share;
  perform 1 from public.live_productos lp
    join public.lives l on l.id = lp.live_id
   where lp.producto_id = p_producto_id and l.vendedor_id = v_usuario
   order by lp.id for update of lp;
  select * into v_producto from public.productos
   where id = p_producto_id and vendedor_id = v_usuario for update;
  if not found then
    return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
  end if;

  -- Con el producto bloqueado ya no entran subastas, reservas ni altas en un live.
  if exists (select 1 from public.subastas where producto_id = p_producto_id) then
    return moderacion.error_live('YA_TUVO_SUBASTA', 'Este producto ya tuvo una subasta.');
  end if;
  if v_producto.estado = 'reservado' or exists (
    select 1 from public.live_reservas where producto_id = p_producto_id and estado = 'abierta'
  ) then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'El producto está reservado en un live.');
  end if;
  if v_producto.estado in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_producto.estado <> 'borrador' then
    return moderacion.error_live('PRODUCTO_NO_DISPONIBLE', 'Este producto ya no se puede publicar.');
  end if;
  if exists (
    select 1 from public.live_productos lp join public.lives l on l.id = lp.live_id
     where lp.producto_id = p_producto_id and l.estado in ('preparando', 'en_vivo')
  ) then
    return moderacion.error_live('PRODUCTO_EN_LIVE', 'El producto está en un live. Podés subastarlo cuando termine.');
  end if;

  update public.productos
     set titulo = v_titulo, descripcion = v_descripcion, categoria_id = p_categoria_id,
         subcategoria_id = p_subcategoria_id, condicion = p_condicion::public.condicion_producto,
         precio_base = v_precio, estado = 'en_subasta',
         tienda_id = coalesce((select id from public.tiendas where usuario_id = v_usuario), tienda_id)
   where id = p_producto_id;
  v_ahora := clock_timestamp();
  insert into public.subastas (producto_id, vendedor_id, estado, precio_actual, incremento_minimo, moneda, inicia_en, finaliza_en)
  values (p_producto_id, v_usuario, 'activa', v_precio, p_incremento, v_producto.moneda, v_ahora, v_ahora + v_duracion)
  returning id into v_subasta_id;
  return jsonb_build_object('ok', true, 'subasta_id', v_subasta_id);
end;
$$;
revoke all on function public.publicar_borrador(uuid, text, text, text, text, text, numeric, numeric, text)
  from public, anon, authenticated, service_role;
grant execute on function public.publicar_borrador(uuid, text, text, text, text, text, numeric, numeric, text)
  to authenticated, service_role;
