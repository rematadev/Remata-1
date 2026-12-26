-- Quien soltó un producto o dejó vencer el pago no puede reservarlo otra vez en ese live.
-- El vendedor, o quien modera productos, puede levantar ese bloqueo.
alter table public.live_reservas add column rehabilitada_en timestamptz;
comment on column public.live_reservas.rehabilitada_en is
  'Cuándo se le permitió a esta persona volver a comprar el producto en el mismo live.';

create or replace function public.reservar_producto_live(p_live_producto_id uuid, p_precio_visto numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_item public.live_productos%rowtype;
  v_live public.lives%rowtype;
  v_producto public.productos%rowtype;
  v_subasta public.subastas%rowtype;
  v_vendedor_id uuid;
  v_ahora timestamptz;
  v_vence timestamptz;
  v_reserva_id uuid;
begin
  if v_error is not null then return v_error; end if;

  select lp.* into v_item from public.live_productos lp where lp.id = p_live_producto_id;
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  select vendedor_id into v_vendedor_id from public.lives where id = v_item.live_id;
  if v_vendedor_id = auth.uid() then
    return moderacion.error_live('PROPIO_PRODUCTO', 'No podés comprar tu propio producto.');
  end if;

  -- Serializa los toques del mismo comprador para que el tope no se esquive en paralelo.
  -- Va antes de la subasta: quien tiene candados de filas nunca espera este.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.reserva:' || auth.uid()::text, 0));

  select * into v_subasta from public.subastas where producto_id = v_item.producto_id for update;
  -- Una reserva vencida no espera al cron.
  perform moderacion.cerrar_reserva(id, 'vencida') from public.live_reservas
    where producto_id = v_item.producto_id and estado = 'abierta' and vence_en <= clock_timestamp();

  select * into v_live from public.lives where id = v_item.live_id for share;
  if moderacion.permiso_live(v_live.id, 'cualquiera') then
    return moderacion.error_live('MODERADOR_NO_PUEDE_COMPRAR', 'No podés reservar productos mientras ayudás en este live.');
  end if;
  select * into v_item from public.live_productos where id = p_live_producto_id for update;
  select * into v_producto from public.productos where id = v_item.producto_id for update;
  -- Releída con el producto bloqueado: incluye una subasta recién creada.
  select * into v_subasta from public.subastas where producto_id = v_item.producto_id for update;

  if v_live.estado <> 'en_vivo' then
    return moderacion.error_live('LIVE_NO_ACTIVO', 'El live no está al aire.');
  end if;
  if v_item.quitado_en is not null then return moderacion.error_producto_quitado_live(); end if;
  if v_item.salio_en is null then
    return moderacion.error_live('PRODUCTO_PROXIMAMENTE', 'Este producto todavía no salió. Esperá a que aparezca en el live.');
  end if;
  if v_item.estado = 'vendido' or v_producto.estado in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_producto.estado = 'reservado' and v_subasta.estado = 'finalizada' then
    return moderacion.error_live('SUBASTA_TERMINADA', 'La subasta de este producto ya terminó.');
  end if;
  if v_item.estado = 'reservado' or v_producto.estado = 'reservado' then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'Otra persona lo reservó primero.');
  end if;
  if v_producto.estado not in ('borrador', 'activo_precio_fijo', 'en_subasta') then
    return moderacion.error_live('PRODUCTO_NO_DISPONIBLE', 'Este producto no está disponible.');
  end if;
  -- También quien liberó: si no, reservar y liberar sin parar mantendría la subasta en pausa.
  if exists (
    select 1 from public.live_reservas
    where live_id = v_item.live_id and producto_id = v_item.producto_id
      and comprador_id = auth.uid() and estado in ('vencida', 'liberada') and rehabilitada_en is null
  ) then
    return moderacion.error_live('RESERVA_VENCIDA_PREVIA', 'Ya habías reservado este producto. Para volver a comprarlo, pedile a quien vende que te habilite.');
  end if;
  if p_precio_visto is distinct from v_item.precio then
    return moderacion.error_live('PRECIO_CAMBIO', 'El precio cambió. Revisá el nuevo precio.')
      || jsonb_build_object('precio', v_item.precio);
  end if;

  v_ahora := clock_timestamp();
  if v_subasta.estado = 'activa' and (v_subasta.finaliza_en <= v_ahora or exists (
    select 1 from moderacion.resultados_en_revision where subasta_id = v_subasta.id and resuelto_en is null
  )) then
    return moderacion.error_live('SUBASTA_TERMINADA', 'La subasta de este producto ya terminó.');
  end if;
  if v_item.precio <= moderacion.puja_mas_alta(v_item.producto_id) then
    return moderacion.error_live('PRECIO_NO_SUPERA_PUJA', 'El precio ya no supera la puja más alta de la subasta.');
  end if;

  if (select count(*) from public.live_reservas
       where comprador_id = auth.uid() and estado = 'abierta' and vence_en > v_ahora) >= 3 then
    return moderacion.error_live('LIMITE_RESERVAS',
      'Ya tenés 3 reservas abiertas. Pagá o liberá alguna para reservar otro producto.');
  end if;

  v_vence := v_ahora + interval '15 minutes';
  insert into public.live_reservas (
    live_id, live_producto_id, producto_id, subasta_id, vendedor_id, comprador_id, precio, moneda, vence_en,
    producto_estado_previo, subasta_estado_previo, tiempo_restante
  )
  values (
    v_item.live_id, v_item.id, v_item.producto_id,
    case when v_subasta.estado in ('activa', 'programada') then v_subasta.id end,
    v_vendedor_id, auth.uid(), v_item.precio, v_item.moneda, v_vence, v_producto.estado,
    case when v_subasta.estado in ('activa', 'programada') then v_subasta.estado end,
    case when v_subasta.estado = 'activa' then v_subasta.finaliza_en - v_ahora end
  )
  returning id into v_reserva_id;

  update public.subastas set estado = 'pausada' where id = v_subasta.id and estado in ('activa', 'programada');
  update public.productos set estado = 'reservado' where id = v_item.producto_id;
  update public.live_productos
     set estado = 'reservado', vence_en = v_vence,
         comprador_nombre = moderacion.nombre_corto(auth.uid())
   where id = v_item.id;

  return jsonb_build_object('ok', true, 'reserva_id', v_reserva_id, 'precio', v_item.precio, 'vence_en', v_vence);
end;
$function$;

create function public.listar_sin_recompra_live(p_live_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_personas jsonb;
begin
  if v_error is not null then return v_error; end if;
  if not moderacion.es_dueno_live(p_live_id) and not moderacion.permiso_live(p_live_id, 'productos') then
    return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('reserva_id', x.id, 'titulo', x.titulo, 'estado', x.estado,
    'comprador_nombre', moderacion.nombre_corto(x.comprador_id)) order by x.resuelta_en desc, x.id), '[]'::jsonb)
  into v_personas
  from (
    select distinct on (r.live_producto_id, r.comprador_id) r.id, r.estado, r.comprador_id, r.resuelta_en, p.titulo
      from public.live_reservas r
      join public.lives l on l.id = r.live_id
      join public.live_productos lp on lp.id = r.live_producto_id
      join public.productos p on p.id = r.producto_id
     where r.live_id = p_live_id and l.estado <> 'finalizado'
       and r.estado in ('vencida', 'liberada') and r.rehabilitada_en is null
       and lp.quitado_en is null and lp.estado <> 'vendido'
     order by r.live_producto_id, r.comprador_id, r.resuelta_en desc
  ) x;
  return jsonb_build_object('ok', true, 'personas', v_personas);
end;
$$;

create function public.permitir_recompra_live(p_reserva_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_reserva public.live_reservas%rowtype;
  v_live public.lives%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_reserva from public.live_reservas where id = p_reserva_id;
  -- Mismo candado que toma la compra: el permiso y el bloqueo se miran con el live quieto.
  select * into v_live from moderacion.tomar_live_productos(v_reserva.live_id);
  if not found then return moderacion.error_live('RESERVA_NO_ENCONTRADA', 'Reserva no encontrada.'); end if;
  if v_live.estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;
  update public.live_reservas set rehabilitada_en = clock_timestamp()
   where live_id = v_reserva.live_id and producto_id = v_reserva.producto_id and comprador_id = v_reserva.comprador_id
     and estado in ('vencida', 'liberada') and rehabilitada_en is null;
  if found then
    perform moderacion.registrar_actividad_live(v_live.id, 'recompra_permitida', v_reserva.live_producto_id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.listar_sin_recompra_live(uuid), public.permitir_recompra_live(uuid) from public, anon;
grant execute on function public.listar_sin_recompra_live(uuid), public.permitir_recompra_live(uuid) to authenticated;
