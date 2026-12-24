-- Topes contra el abuso y privacidad del chat.
-- CREATE OR REPLACE conserva los permisos de las funciones originales.

-- Máximo 3 reservas abiertas y en plazo por comprador, entre todos los lives.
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

-- Máximo 10 lives creados por vendedor en 24 horas.
create index lives_vendedor_creado_idx on public.lives (vendedor_id, created_at);

create or replace function public.crear_live(p_titulo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_titulo text := btrim(coalesce(p_titulo, ''));
  v_id uuid;
begin
  if v_error is not null then return v_error; end if;
  if char_length(v_titulo) not between 1 and 80 then
    return moderacion.error_live('TITULO_INVALIDO', 'El título tiene que tener entre 1 y 80 caracteres.');
  end if;
  -- Serializa las altas del mismo vendedor para que el tope no se esquive en paralelo.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.crear:' || auth.uid()::text, 0));
  if (select count(*) from public.lives
       where vendedor_id = auth.uid() and created_at > clock_timestamp() - interval '24 hours') >= 10 then
    return moderacion.error_live('LIMITE_LIVES', 'Ya creaste 10 lives en las últimas 24 horas. Probá más tarde.');
  end if;
  begin
    insert into public.lives (vendedor_id, titulo) values (auth.uid(), v_titulo) returning id into v_id;
  exception when unique_violation then
    return moderacion.error_live('LIVE_ABIERTO', 'Ya tenés un live sin finalizar.');
  end;
  return jsonb_build_object('ok', true, 'live_id', v_id);
end;
$$;

-- El chat es público: el id del autor no se expone, ni por select ni por Realtime.
alter table public.live_mensajes add column es_vendedor boolean not null default false;
update public.live_mensajes m set es_vendedor = true
  from public.lives l where l.id = m.live_id and l.vendedor_id = m.usuario_id;

revoke select on public.live_mensajes from anon, authenticated;
grant select (id, live_id, autor_nombre, texto, es_vendedor, oculto_en, created_at)
  on public.live_mensajes to anon, authenticated;

create or replace function public.enviar_mensaje_live(p_live_id uuid, p_texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_texto text := regexp_replace(coalesce(p_texto, ''), '^\s+|\s+$', '', 'g');
  v_vendedor_id uuid;
  v_id uuid;
begin
  if v_error is not null then return v_error; end if;
  select vendedor_id into v_vendedor_id from public.lives where id = p_live_id and estado = 'en_vivo' for share;
  if not found then
    return moderacion.error_live('LIVE_NO_ACTIVO', 'El live no está al aire.');
  end if;
  if char_length(v_texto) not between 1 and 200 then
    return moderacion.error_live('MENSAJE_INVALIDO', 'El mensaje tiene que tener entre 1 y 200 caracteres.');
  end if;
  -- Serializa los envíos del mismo usuario para que el límite no se esquive en paralelo.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.chat:' || auth.uid()::text, 0));
  if (select count(*) from public.live_mensajes
       where usuario_id = auth.uid() and created_at > clock_timestamp() - interval '10 seconds') >= 5 then
    return moderacion.error_live('LIMITE_MENSAJES', 'Estás escribiendo muy rápido. Esperá unos segundos.');
  end if;
  insert into public.live_mensajes (live_id, usuario_id, autor_nombre, texto, es_vendedor)
  values (p_live_id, auth.uid(), moderacion.nombre_corto(auth.uid()), v_texto, v_vendedor_id = auth.uid())
  returning id into v_id;
  return jsonb_build_object('ok', true, 'mensaje_id', v_id);
end;
$$;
