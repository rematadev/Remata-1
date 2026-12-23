-- Reservas "primero gana" de 15 minutos, con la subasta del producto en pausa.
-- Orden de candados: moderación, subasta, live, producto en vivo, producto.

create type public.estado_reserva_live as enum ('abierta', 'pagada', 'liberada', 'vencida', 'cancelada');

create table public.live_reservas (
  id uuid primary key default extensions.gen_random_uuid(),
  live_id uuid not null references public.lives (id) on delete restrict,
  live_producto_id uuid not null references public.live_productos (id) on delete restrict,
  producto_id uuid not null references public.productos (id) on delete restrict,
  subasta_id uuid references public.subastas (id) on delete restrict,
  vendedor_id uuid not null references public.usuarios (id) on delete restrict,
  comprador_id uuid not null references public.usuarios (id) on delete restrict,
  precio numeric(12, 2) not null,
  moneda text not null,
  estado public.estado_reserva_live not null default 'abierta',
  vence_en timestamptz not null,
  pago_reportado_en timestamptz,
  resuelta_en timestamptz,
  producto_estado_previo public.estado_producto not null,
  subasta_estado_previo public.estado_subasta,
  tiempo_restante interval,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index live_reservas_producto_abierta_idx on public.live_reservas (producto_id) where estado = 'abierta';
create index live_reservas_comprador_idx on public.live_reservas (comprador_id, live_id, producto_id);
create index live_reservas_vendedor_idx on public.live_reservas (vendedor_id);
create index live_reservas_vence_idx on public.live_reservas (vence_en) where estado = 'abierta';
create trigger set_live_reservas_updated_at before update on public.live_reservas
for each row execute function public.set_updated_at();

alter table public.live_reservas enable row level security;
revoke all on public.live_reservas from public, anon, authenticated;
grant select on public.live_reservas to authenticated;
grant select, insert, update, delete on public.live_reservas to service_role;

create policy live_reservas_select_partes on public.live_reservas for select to authenticated
  using ((select auth.uid()) in (comprador_id, vendedor_id));
create policy cuenta_remata_habilitada on public.live_reservas as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

-- Devuelve el producto a la venta y reanuda la subasta con el tiempo que le quedaba.
create function moderacion.cerrar_reserva(p_reserva_id uuid, p_estado public.estado_reserva_live)
returns boolean
language plpgsql set search_path = '' as $$
declare
  v_reserva public.live_reservas%rowtype;
begin
  perform 1 from public.subastas
   where id = (select subasta_id from public.live_reservas where id = p_reserva_id) for update;
  update public.live_reservas set estado = p_estado, resuelta_en = clock_timestamp()
   where id = p_reserva_id and estado = 'abierta'
  returning * into v_reserva;
  if not found then return false; end if;

  update public.subastas
     set estado = v_reserva.subasta_estado_previo,
         finaliza_en = case when v_reserva.subasta_estado_previo = 'activa'
                            then clock_timestamp() + v_reserva.tiempo_restante else finaliza_en end
   where id = v_reserva.subasta_id and estado = 'pausada';
  update public.live_productos set estado = 'disponible', vence_en = null, comprador_nombre = null
   where id = v_reserva.live_producto_id;
  update public.productos set estado = v_reserva.producto_estado_previo
   where id = v_reserva.producto_id and estado = 'reservado';
  return true;
end;
$$;

-- Bloquea la reserva de quien llama. Devuelve null si sigue abierta y en plazo.
create function moderacion.tomar_reserva(p_reserva_id uuid, p_como_vendedor boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_reserva public.live_reservas%rowtype;
begin
  select * into v_reserva from public.live_reservas
   where id = p_reserva_id
     and case when p_como_vendedor then vendedor_id else comprador_id end = (select auth.uid());
  if not found then
    return moderacion.error_live('RESERVA_NO_ENCONTRADA', 'Reserva no encontrada.');
  end if;
  perform 1 from public.subastas where id = v_reserva.subasta_id for update;
  select * into v_reserva from public.live_reservas where id = p_reserva_id for update;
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

revoke all on function moderacion.cerrar_reserva(uuid, public.estado_reserva_live),
  moderacion.tomar_reserva(uuid, boolean) from public, anon, authenticated, service_role;

create function public.reservar_producto_live(p_live_producto_id uuid, p_precio_visto numeric) returns jsonb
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

create function public.reportar_pago_reserva(p_reserva_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_reserva(p_reserva_id, false);
  if v_error is not null then return v_error; end if;
  update public.live_reservas set pago_reportado_en = coalesce(pago_reportado_en, clock_timestamp())
   where id = p_reserva_id;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.liberar_reserva(p_reserva_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_reserva(p_reserva_id, false);
  if v_error is not null then return v_error; end if;
  if exists (select 1 from public.live_reservas where id = p_reserva_id and pago_reportado_en is not null) then
    return moderacion.error_live('PAGO_YA_REPORTADO', 'Ya avisaste que pagaste: no podés liberar la reserva.');
  end if;
  perform moderacion.cerrar_reserva(p_reserva_id, 'liberada');
  return jsonb_build_object('ok', true);
end;
$$;

create function public.vencer_reservas_live() returns integer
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

-- Un producto reservado o vendido en un live no puede abrir una subasta.
create function moderacion.validar_sin_reserva_live() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.productos where id = new.producto_id for share;
  if exists (
    select 1 from public.live_reservas where producto_id = new.producto_id and estado in ('abierta', 'pagada')
  ) then
    raise exception 'El producto está reservado o vendido en un live.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function moderacion.validar_sin_reserva_live() from public, anon, authenticated, service_role;
create trigger validar_sin_reserva_live before insert on public.subastas
for each row execute function moderacion.validar_sin_reserva_live();

revoke all on function public.reservar_producto_live(uuid, numeric), public.reportar_pago_reserva(uuid),
  public.liberar_reserva(uuid), public.vencer_reservas_live() from public, anon, authenticated, service_role;
grant execute on function public.reservar_producto_live(uuid, numeric), public.reportar_pago_reserva(uuid),
  public.liberar_reserva(uuid) to authenticated, service_role;
-- Como el cierre de subastas: la app puede pedirlo al abrir una página.
grant execute on function public.vencer_reservas_live() to anon, authenticated, service_role;

select cron.schedule(
  'vencer-reservas-live',
  '* * * * *',
  $$select public.vencer_reservas_live()$$
);

alter publication supabase_realtime add table public.live_reservas;
