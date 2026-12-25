-- Lista de productos. Candados: moderación, subasta y reserva si aplican, live, ítem, producto.
alter table public.live_productos
  add column orden integer,
  add column salio_en timestamptz,
  add column quitado_en timestamptz;

with posiciones as (
  select lp.id, row_number() over (partition by lp.live_id order by lp.created_at, lp.id)::integer as orden,
         case when l.estado <> 'preparando' or l.producto_mostrado_id = lp.id
              then greatest(lp.created_at, l.iniciado_en) end as salio_en
  from public.live_productos lp join public.lives l on l.id = lp.live_id
)
update public.live_productos lp set orden = p.orden, salio_en = p.salio_en
from posiciones p where p.id = lp.id;

alter table public.live_productos alter column orden set not null;
create index live_productos_orden_idx on public.live_productos (live_id, orden);

alter policy live_productos_select on public.live_productos
  using (quitado_en is null and exists (select 1 from public.lives l where l.id = live_id));

create function moderacion.fin_lista_live(p_live_id uuid) returns integer
language sql stable set search_path = '' as $$
  select coalesce(max(orden), 0) + 1 from public.live_productos where live_id = p_live_id;
$$;

create function moderacion.error_producto_quitado_live() returns jsonb
language sql immutable set search_path = '' as $$
  select moderacion.error_live('PRODUCTO_QUITADO', 'Este producto ya no está en el live.');
$$;

create function moderacion.live_de_producto_propio(p_live_producto_id uuid) returns setof public.lives
language sql set search_path = '' as $$
  select l.* from public.lives l join public.live_productos lp on l.id = lp.live_id
   where lp.id = p_live_producto_id and l.vendedor_id = (select auth.uid())
     for no key update of l;
$$;

create function moderacion.siguiente_producto_live(p_live_id uuid, p_actual uuid, p_espera boolean) returns uuid
language sql stable set search_path = '' as $$
  select lp.id
    from public.live_productos lp join public.productos p on p.id = lp.producto_id
   where lp.live_id = p_live_id and lp.quitado_en is null and lp.id is distinct from p_actual
     and (not p_espera or lp.salio_en is null) and lp.estado = 'disponible'
     and p.estado in ('borrador', 'activo_precio_fijo', 'en_subasta')
     and not coalesce(lp.precio <= moderacion.puja_mas_alta(p.id), false)
     and not exists (
       select 1 from public.subastas s
        where s.producto_id = p.id and s.estado = 'activa'
          and (s.finaliza_en <= statement_timestamp() or exists (
            select 1 from moderacion.resultados_en_revision r where r.subasta_id = s.id and r.resuelto_en is null
          ))
     )
   order by lp.orden, lp.id limit 1;
$$;

create function moderacion.marcar_salida_live(p_live_producto_id uuid) returns void
language sql set search_path = '' as $$
  update public.live_productos set salio_en = clock_timestamp()
   where id = p_live_producto_id and salio_en is null;
$$;

revoke all on function moderacion.fin_lista_live(uuid), moderacion.error_producto_quitado_live(),
  moderacion.live_de_producto_propio(uuid), moderacion.siguiente_producto_live(uuid, uuid, boolean),
  moderacion.marcar_salida_live(uuid) from public, anon, authenticated, service_role;


create or replace function public.iniciar_live(p_live_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_live public.lives%rowtype;
  v_primero uuid;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado <> 'preparando' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya se inició o finalizó.');
  end if;
  v_primero := moderacion.siguiente_producto_live(p_live_id, null, false);
  perform moderacion.marcar_salida_live(v_primero);
  update public.lives set estado = 'en_vivo', iniciado_en = clock_timestamp(), producto_mostrado_id = v_primero
   where id = p_live_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.agregar_producto_live(p_live_id uuid, p_producto_id uuid, p_precio numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_producto public.productos%rowtype;
  v_precio numeric := round(p_precio, 2);
  v_id uuid;
  v_item public.live_productos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  select * into v_item from public.live_productos where live_id = p_live_id and producto_id = p_producto_id for update;
  select * into v_producto from public.productos where id = p_producto_id and vendedor_id = auth.uid() for update;
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  if v_producto.estado not in ('borrador', 'activo_precio_fijo', 'en_subasta') then
    return moderacion.error_live('PRODUCTO_NO_DISPONIBLE', 'Este producto no está disponible para la venta.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 9999999999.99 then
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if v_precio <= moderacion.puja_mas_alta(p_producto_id) then
    return moderacion.error_live('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.');
  end if;
  if v_item.id is null then
    insert into public.live_productos (live_id, producto_id, precio, moneda, orden)
    values (p_live_id, p_producto_id, v_precio, v_producto.moneda, moderacion.fin_lista_live(p_live_id))
    returning id into v_id;
  elsif v_item.quitado_en is not null then
    update public.live_productos
       set precio = v_precio, moneda = v_producto.moneda, orden = moderacion.fin_lista_live(p_live_id),
           salio_en = null, quitado_en = null
     where id = v_item.id returning id into v_id;
  else
    return moderacion.error_live('PRODUCTO_REPETIDO', 'El producto ya está en este live.');
  end if;
  return jsonb_build_object('ok', true, 'live_producto_id', v_id);
end;
$$;

create or replace function public.actualizar_precio_live(p_live_producto_id uuid, p_precio numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
  update public.live_productos set precio = v_precio where id = v_item.id;
  return jsonb_build_object('ok', true, 'precio', v_precio);
end;
$$;

create or replace function public.mostrar_producto_live(p_live_id uuid, p_live_producto_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_item public.live_productos%rowtype;
  v_estado_producto public.estado_producto;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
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
  return jsonb_build_object('ok', true);
end;
$$;

create function public.pasar_siguiente_live(p_live_id uuid, p_desde uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_siguiente uuid;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado <> 'en_vivo' then return moderacion.error_live('LIVE_NO_ACTIVO', 'El live no está al aire.'); end if;

  if p_desde is distinct from v_live.producto_mostrado_id then
    return jsonb_build_object('ok', true, 'live_producto_id', v_live.producto_mostrado_id);
  end if;
  v_siguiente := moderacion.siguiente_producto_live(p_live_id, v_live.producto_mostrado_id, true);
  perform moderacion.marcar_salida_live(v_siguiente);
  if v_siguiente is distinct from v_live.producto_mostrado_id then
    update public.lives set producto_mostrado_id = v_siguiente where id = p_live_id;
  end if;
  return jsonb_build_object('ok', true, 'live_producto_id', v_siguiente);
end;
$$;

create function public.reordenar_productos_live(p_live_id uuid, p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_espera uuid[];
  v_ids uuid[];
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;

  select array(select id from public.live_productos where live_id = p_live_id
                and salio_en is null and quitado_en is null and id is distinct from v_live.producto_mostrado_id order by id)
    into v_espera;
  select array(select id from unnest(p_ids) id order by id) into v_ids;
  if p_ids is null or v_ids <> v_espera then
    return moderacion.error_live('LISTA_CAMBIO', 'La lista cambió. Actualizala y volvé a intentar.');
  end if;

  with posiciones as (
    select orden, row_number() over (order by orden, id) as pos from public.live_productos where id = any(v_espera)
  )
  update public.live_productos lp set orden = p.orden
    from unnest(p_ids) with ordinality as nuevo(id, pos) join posiciones p using (pos)
   where lp.id = nuevo.id and lp.orden <> p.orden;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.quitar_producto_live(p_live_producto_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_item public.live_productos%rowtype;
  v_estado_producto public.estado_producto;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.live_de_producto_propio(p_live_producto_id);
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  if v_live.estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;
  select * into v_item from public.live_productos where id = p_live_producto_id for update;
  if v_item.quitado_en is not null then return moderacion.error_producto_quitado_live(); end if;
  select estado into v_estado_producto from public.productos where id = v_item.producto_id for share;
  if v_item.estado = 'vendido' or v_estado_producto in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_item.estado = 'reservado' or v_estado_producto = 'reservado' then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'No podés quitar un producto reservado.');
  end if;
  update public.live_productos set quitado_en = clock_timestamp() where id = p_live_producto_id;
  -- Realtime no entrega el ítem que deja de ser visible; el evento del live permite recargar la lista.
  update public.lives set producto_mostrado_id =
    case when producto_mostrado_id = p_live_producto_id then null else producto_mostrado_id end
    where id = v_live.id;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.editar_producto_live(p_live_producto_id uuid, p_precio numeric, p_descripcion text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_descripcion text := regexp_replace(coalesce(p_descripcion, ''), '^\s+|\s+$', '', 'g');
  v_resultado jsonb;
begin
  if v_error is not null then return v_error; end if;
  if char_length(v_descripcion) not between 10 and 2000 then
    return moderacion.error_live('DESCRIPCION_INVALIDA', 'La descripción tiene que tener entre 10 y 2000 caracteres.');
  end if;
  v_resultado := public.actualizar_precio_live(p_live_producto_id, p_precio);
  if v_resultado->>'ok' = 'true' then
    update public.productos p set descripcion = v_descripcion
     from public.live_productos lp where lp.id = p_live_producto_id and lp.producto_id = p.id;
  end if;
  return v_resultado;
end;
$$;


create function public.crear_producto_live(
  p_live_id uuid, p_producto_id uuid, p_titulo text, p_precio numeric, p_condicion text, p_foto_path text,
  p_descripcion text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_titulo text := regexp_replace(coalesce(p_titulo, ''), '^\s+|\s+$', '', 'g');
  v_descripcion text := regexp_replace(coalesce(p_descripcion, ''), '^\s+|\s+$', '', 'g');
  v_precio numeric := round(p_precio, 2);
  -- La URL pública sale del emisor del token firmado: el cliente no puede elegir el dominio.
  v_base text := substring((select auth.jwt()) ->> 'iss' from '^(https?://.+)/auth/v1/?$');
  v_producto public.productos%rowtype;
  v_foto text;
  v_item_id uuid;
  v_alta jsonb;
begin
  if v_error is not null then return v_error; end if;
  if p_live_id is null or p_producto_id is null then
    return moderacion.error_live('DATOS_INVALIDOS', 'Revisá los datos del producto.');
  end if;
  if char_length(v_titulo) not between 5 and 120 then
    return moderacion.error_live('TITULO_INVALIDO', 'El título tiene que tener entre 5 y 120 caracteres.');
  end if;
  if p_descripcion is not null and char_length(v_descripcion) not between 10 and 2000 then
    return moderacion.error_live('DESCRIPCION_INVALIDA', 'La descripción tiene que tener entre 10 y 2000 caracteres.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 999999 then -- mismo tope que el formulario de publicar
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if p_condicion is null
     or p_condicion <> all (pg_catalog.enum_range(null::public.condicion_producto)::text[]) then
    return moderacion.error_live('CONDICION_INVALIDA', 'Elegí la condición del producto.');
  end if;
  if v_base is null or p_foto_path is null or p_foto_path !~ ('^' || v_usuario::text
       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$') then
    return moderacion.error_live('FOTO_INVALIDA', 'Volvé a subir la foto.');
  end if;
  v_foto := v_base || '/storage/v1/object/public/fotos-productos/' || p_foto_path;

  -- Serializa las cargas del mismo vendedor; va antes de cualquier candado de filas.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.carga:' || v_usuario::text, 0));

  select * into v_producto from public.productos where id = p_producto_id;
  if found then
    select id into v_item_id from public.live_productos where live_id = p_live_id and producto_id = p_producto_id;
    if v_item_id is not null and v_producto.vendedor_id = v_usuario and v_producto.titulo = v_titulo
       and v_producto.precio_base = v_precio and v_producto.condicion::text = p_condicion
       and v_producto.descripcion = v_descripcion and v_producto.fotos = jsonb_build_array(v_foto) then
      return jsonb_build_object('ok', true, 'producto_id', p_producto_id, 'live_producto_id', v_item_id);
    end if;
    return moderacion.error_live('SOLICITUD_REUSADA', 'No pudimos repetir la carga. Volvé a abrir la carga rápida.');
  end if;

  -- Menos de 12 h: la limpieza de huérfanas (24 h) no puede borrarla mientras se usa.
  if not exists (
    select 1 from storage.objects where bucket_id = 'fotos-productos' and name = p_foto_path
      and created_at > clock_timestamp() - interval '12 hours'
  ) then
    return moderacion.error_live('FOTO_INVALIDA', 'Volvé a subir la foto.');
  end if;

  -- El bloque deshace el producto si el live lo rechaza.
  begin
    insert into public.productos (id, tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, descripcion, condicion, precio_base, fotos)
    values (p_producto_id, (select id from public.tiendas where usuario_id = v_usuario), v_usuario,
      'otros', 'otros-otros', v_titulo, v_descripcion, p_condicion::public.condicion_producto, v_precio, jsonb_build_array(v_foto))
    on conflict (id) do nothing;
    -- Otro vendedor usó el mismo id a la vez (el candado es por vendedor).
    if not found then
      return moderacion.error_live('SOLICITUD_REUSADA', 'No pudimos repetir la carga. Volvé a abrir la carga rápida.');
    end if;
    v_alta := public.agregar_producto_live(p_live_id, p_producto_id, v_precio);
    if not (v_alta ->> 'ok')::boolean then
      raise exception using errcode = 'RMT01';
    end if;
  exception when sqlstate 'RMT01' then
    return v_alta;
  end;
  return jsonb_build_object('ok', true, 'producto_id', p_producto_id, 'live_producto_id', v_alta -> 'live_producto_id');
end;
$$;

-- La firma anterior sigue disponible para la carga rápida sin descripción.
create or replace function public.crear_producto_live(
  p_live_id uuid, p_producto_id uuid, p_titulo text, p_precio numeric, p_condicion text, p_foto_path text
) returns jsonb
language sql security definer set search_path = '' as $$
  select public.crear_producto_live(p_live_id, p_producto_id, p_titulo, p_precio, p_condicion, p_foto_path, null::text);
$$;

create or replace function moderacion.cerrar_reserva(p_reserva_id uuid, p_estado public.estado_reserva_live)
returns boolean
language plpgsql set search_path = '' as $$
declare
  v_reserva public.live_reservas%rowtype;
  v_live public.lives%rowtype;
  v_reencolar boolean := false;
begin
  perform 1 from public.subastas
   where id = (select subasta_id from public.live_reservas where id = p_reserva_id) for update;
  update public.live_reservas set estado = p_estado, resuelta_en = clock_timestamp()
   where id = p_reserva_id and estado = 'abierta'
  returning * into v_reserva;
  if not found then return false; end if;

  if p_estado in ('vencida', 'liberada') then
    select * into v_live from public.lives where id = v_reserva.live_id for no key update;
    v_reencolar := v_live.estado <> 'finalizado'
      and v_live.producto_mostrado_id is distinct from v_reserva.live_producto_id;
  end if;

  update public.subastas
     set estado = v_reserva.subasta_estado_previo,
         finaliza_en = case when v_reserva.subasta_estado_previo = 'activa'
                            then clock_timestamp() + v_reserva.tiempo_restante else finaliza_en end
   where id = v_reserva.subasta_id and estado = 'pausada';
  update public.live_productos
     set estado = 'disponible', vence_en = null, comprador_nombre = null,
         orden = case when v_reencolar then moderacion.fin_lista_live(v_reserva.live_id) else orden end,
         salio_en = case when v_reencolar then null else salio_en end
   where id = v_reserva.live_producto_id;
  update public.productos set estado = v_reserva.producto_estado_previo
   where id = v_reserva.producto_id and estado = 'reservado';
  return true;
end;
$$;

-- Cerrar una reserva ahora bloquea el live: en un lote, esperar otra reserva con el live tomado trabaría
-- a quien la tiene y espera el live. La que esté ocupada queda para la próxima pasada.
create or replace function public.vencer_reservas_live() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_candidata record;
  v_vencidas integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  for v_candidata in
    select id, subasta_id from public.live_reservas
     where estado = 'abierta' and vence_en <= clock_timestamp()
     order by vence_en
  loop
    begin
      if v_candidata.subasta_id is not null then
        perform 1 from public.subastas where id = v_candidata.subasta_id for update skip locked;
        if not found then continue; end if;
      end if;
      perform 1 from public.live_reservas where id = v_candidata.id for update skip locked;
      if not found then continue; end if;
      if moderacion.cerrar_reserva(v_candidata.id, 'vencida') then
        v_vencidas := v_vencidas + 1;
      end if;
    exception when others then
      raise warning 'vencer_reservas_live: reserva % no se pudo vencer: % (SQLSTATE %)',
        v_candidata.id, sqlerrm, sqlstate;
    end;
  end loop;
  return v_vencidas;
end;
$$;

create or replace function public.reservar_producto_live(p_live_producto_id uuid, p_precio_visto numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
      and comprador_id = auth.uid() and estado in ('vencida', 'liberada')
  ) then
    return moderacion.error_live('RESERVA_VENCIDA_PREVIA', 'Ya reservaste este producto en este live: no podés reservarlo de nuevo.');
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
$$;

create or replace function public.publicar_borrador(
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
     where lp.producto_id = p_producto_id and lp.quitado_en is null and l.estado in ('preparando', 'en_vivo')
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

revoke all on function
  public.iniciar_live(uuid), public.agregar_producto_live(uuid, uuid, numeric),
  public.actualizar_precio_live(uuid, numeric), public.mostrar_producto_live(uuid, uuid),
  public.reservar_producto_live(uuid, numeric), public.pasar_siguiente_live(uuid, uuid),
  public.reordenar_productos_live(uuid, uuid[]), public.quitar_producto_live(uuid),
  public.editar_producto_live(uuid, numeric, text),
  public.crear_producto_live(uuid, uuid, text, numeric, text, text),
  public.crear_producto_live(uuid, uuid, text, numeric, text, text, text),
  public.publicar_borrador(uuid, text, text, text, text, text, numeric, numeric, text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.iniciar_live(uuid), public.agregar_producto_live(uuid, uuid, numeric),
  public.actualizar_precio_live(uuid, numeric), public.mostrar_producto_live(uuid, uuid),
  public.reservar_producto_live(uuid, numeric), public.pasar_siguiente_live(uuid, uuid),
  public.reordenar_productos_live(uuid, uuid[]), public.quitar_producto_live(uuid),
  public.editar_producto_live(uuid, numeric, text),
  public.crear_producto_live(uuid, uuid, text, numeric, text, text),
  public.crear_producto_live(uuid, uuid, text, numeric, text, text, text),
  public.publicar_borrador(uuid, text, text, text, text, text, numeric, numeric, text)
  to authenticated, service_role;
revoke all on function moderacion.cerrar_reserva(uuid, public.estado_reserva_live)
  from public, anon, authenticated, service_role;
