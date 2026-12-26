-- Cobro con QR para reservas de lives y órdenes de subasta, con proveedor simulado.
-- Orden de candados: moderación, subasta, reserva u orden, (live, producto en vivo, producto), pago.

create table moderacion.pagos_config (
  id boolean primary key default true check (id),
  -- Sin proveedor todo sigue a mano. Ninguna migración lo prende.
  proveedor text check (proveedor in ('simulado'))
);
insert into moderacion.pagos_config default values;
alter table moderacion.pagos_config enable row level security;
revoke all on moderacion.pagos_config from public, anon, authenticated, service_role;

create function moderacion.proveedor_pagos() returns text
language sql stable set search_path = ''
as $$ select proveedor from moderacion.pagos_config; $$;

create function public.pagos_activos() returns boolean
language sql stable security definer set search_path = ''
as $$ select moderacion.proveedor_pagos() is not null; $$;

create type public.estado_pago as enum ('pendiente', 'pagado', 'vencido', 'anulado', 'a_devolver', 'devuelto');

create table public.pagos (
  id uuid primary key default extensions.gen_random_uuid(),
  live_reserva_id uuid references public.live_reservas (id) on delete restrict,
  orden_id uuid references public.ordenes (id) on delete restrict,
  comprador_id uuid not null references public.usuarios (id) on delete restrict,
  vendedor_id uuid not null references public.usuarios (id) on delete restrict,
  producto_id uuid not null references public.productos (id) on delete restrict,
  monto numeric(12, 2) not null check (monto > 0),
  moneda text not null,
  proveedor text not null,
  referencia text not null unique,
  contenido_qr text not null,
  estado public.estado_pago not null default 'pendiente',
  vence_en timestamptz not null,
  pagado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pagos_origen_chk check (num_nonnulls(live_reserva_id, orden_id) = 1)
);
create unique index pagos_reserva_pendiente_idx on public.pagos (live_reserva_id) where estado = 'pendiente';
create unique index pagos_orden_pendiente_idx on public.pagos (orden_id) where estado = 'pendiente';
create index pagos_reserva_idx on public.pagos (live_reserva_id);
create index pagos_orden_idx on public.pagos (orden_id);
create index pagos_comprador_idx on public.pagos (comprador_id);
create index pagos_vendedor_idx on public.pagos (vendedor_id);
create trigger set_pagos_updated_at before update on public.pagos
for each row execute function public.set_updated_at();

alter table public.pagos enable row level security;
revoke all on public.pagos from public, anon, authenticated;
-- Sin referencia ni contenido_qr: el QR solo lo entrega crear_pago_* al comprador.
grant select (id, live_reserva_id, orden_id, comprador_id, vendedor_id, producto_id, monto, moneda,
  proveedor, estado, vence_en, pagado_en, created_at, updated_at) on public.pagos to authenticated;
grant select, insert, update, delete on public.pagos to service_role;

create policy pagos_select_partes on public.pagos for select to authenticated
  using ((select auth.uid()) in (comprador_id, vendedor_id));
create policy cuenta_remata_habilitada on public.pagos as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

create function moderacion.respuesta_pago(p_pago public.pagos) returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('ok', true, 'pago_id', p_pago.id, 'estado', p_pago.estado, 'monto', p_pago.monto,
    'moneda', p_pago.moneda, 'contenido_qr', p_pago.contenido_qr, 'vence_en', p_pago.vence_en);
$$;

-- Con un proveedor real, el identificador y el QR los va a dar su API.
create function moderacion.nuevo_pago(
  p_reserva_id uuid, p_orden_id uuid, p_comprador_id uuid, p_vendedor_id uuid, p_producto_id uuid,
  p_monto numeric, p_moneda text, p_vence_en timestamptz
) returns public.pagos
language plpgsql set search_path = '' as $$
declare
  v_referencia text := 'sim-' || replace(extensions.gen_random_uuid()::text, '-', '');
  v_pago public.pagos%rowtype;
begin
  insert into public.pagos (live_reserva_id, orden_id, comprador_id, vendedor_id, producto_id, monto, moneda,
    proveedor, referencia, contenido_qr, vence_en)
  values (p_reserva_id, p_orden_id, p_comprador_id, p_vendedor_id, p_producto_id, p_monto, p_moneda,
    moderacion.proveedor_pagos(), v_referencia, 'REMATA-SIMULADO:' || v_referencia, p_vence_en)
  returning * into v_pago;
  return v_pago;
end;
$$;

create function public.crear_pago_reserva(p_reserva_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_reserva public.live_reservas%rowtype;
  v_pago public.pagos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if moderacion.proveedor_pagos() is null then
    return moderacion.error_live('PAGO_NO_DISPONIBLE', 'El pago con QR no está disponible.');
  end if;
  v_error := moderacion.tomar_reserva(p_reserva_id, false);
  if v_error is not null then return v_error; end if;

  select * into v_pago from public.pagos where live_reserva_id = p_reserva_id and estado = 'pendiente';
  if found then return moderacion.respuesta_pago(v_pago); end if;

  select * into v_reserva from public.live_reservas where id = p_reserva_id;
  -- El plazo se reinicia una sola vez: con el primer QR de la reserva.
  if not exists (select 1 from public.pagos where live_reserva_id = p_reserva_id) then
    update public.live_reservas set vence_en = clock_timestamp() + interval '15 minutes'
     where id = p_reserva_id returning * into v_reserva;
    update public.live_productos set vence_en = v_reserva.vence_en where id = v_reserva.live_producto_id;
  end if;

  v_pago := moderacion.nuevo_pago(v_reserva.id, null, v_reserva.comprador_id, v_reserva.vendedor_id,
    v_reserva.producto_id, v_reserva.precio, v_reserva.moneda, v_reserva.vence_en);
  return moderacion.respuesta_pago(v_pago);
end;
$$;

create function public.crear_pago_orden(p_orden_id uuid) returns jsonb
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
  if v_orden.subasta_id is null or v_orden.estado <> 'pago_pendiente' then
    return moderacion.error_live('ORDEN_NO_PAGABLE', 'Esta orden no está para pagar.');
  end if;

  update public.pagos set estado = 'vencido'
   where orden_id = p_orden_id and estado = 'pendiente' and vence_en <= clock_timestamp();
  select * into v_pago from public.pagos where orden_id = p_orden_id and estado = 'pendiente';
  if not found then
    v_pago := moderacion.nuevo_pago(null, v_orden.id, v_orden.comprador_id, v_orden.vendedor_id,
      v_orden.producto_id, v_orden.monto, v_orden.moneda, clock_timestamp() + interval '15 minutes');
  end if;
  return moderacion.respuesta_pago(v_pago);
end;
$$;

-- Venta de una reserva de live: la usan la confirmación a mano y la acreditación del pago.
create function moderacion.cerrar_venta_reserva(p_reserva_id uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_reserva public.live_reservas%rowtype;
  v_orden_id uuid;
begin
  update public.live_reservas set estado = 'pagada', resuelta_en = clock_timestamp()
   where id = p_reserva_id returning * into v_reserva;
  update public.pagos set estado = 'anulado' where live_reserva_id = p_reserva_id and estado = 'pendiente';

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
  return v_orden_id;
end;
$$;

-- Única vía para acreditar un pago; la va a usar también el aviso de la empresa real.
create function moderacion.acreditar_pago(p_proveedor text, p_referencia text, p_monto numeric, p_moneda text)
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
    -- Se lo queda quien pagó solo si nadie más lo compró, lo reservó ni lo ganó.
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
      -- Subasta ya terminada con ganador que el cron todavía no cerró.
      and not coalesce(v_subasta.estado = 'activa' and v_subasta.finaliza_en <= clock_timestamp()
        and v_subasta.ganador_id is not null and v_subasta.total_pujas > 0
        and (v_subasta.precio_reserva is null or v_subasta.precio_actual >= v_subasta.precio_reserva), false);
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

create function public.simular_pago(p_pago_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_pago public.pagos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if moderacion.proveedor_pagos() is distinct from 'simulado' then
    return moderacion.error_live('PAGO_NO_DISPONIBLE', 'El pago simulado no está disponible.');
  end if;
  select * into v_pago from public.pagos
   where id = p_pago_id and comprador_id = (select auth.uid()) and proveedor = 'simulado';
  if not found then return moderacion.error_live('PAGO_NO_ENCONTRADO', 'Pago no encontrado.'); end if;
  return moderacion.acreditar_pago(v_pago.proveedor, v_pago.referencia, v_pago.monto, v_pago.moneda);
end;
$$;

-- Igual que antes, más: no vence una reserva con plazo vigente (pudo reiniciarse mientras
-- se esperaba el candado) y cierra su QR.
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
     and (p_estado <> 'vencida' or vence_en <= clock_timestamp())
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
  update public.pagos
     set estado = (case when p_estado = 'vencida' then 'vencido' else 'anulado' end)::public.estado_pago
   where live_reserva_id = p_reserva_id and estado = 'pendiente';
  return true;
end;
$$;

-- Igual que antes, más el vencimiento de los QR de órdenes.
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
      -- Con un proveedor real, acá se consulta el estado del QR antes de vencer.
      if moderacion.cerrar_reserva(v_candidata.id, 'vencida') then
        v_vencidas := v_vencidas + 1;
      end if;
    exception when others then
      raise warning 'vencer_reservas_live: reserva % no se pudo vencer: % (SQLSTATE %)',
        v_candidata.id, sqlerrm, sqlstate;
    end;
  end loop;

  -- Con un proveedor real, también se consulta antes de vencer.
  update public.pagos set estado = 'vencido'
   where id in (select id from public.pagos
                 where orden_id is not null and estado = 'pendiente' and vence_en <= clock_timestamp()
                   for update skip locked);
  return v_vencidas;
end;
$$;

create or replace function public.reportar_pago_reserva(p_reserva_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
begin
  if v_error is not null then return v_error; end if;
  if moderacion.proveedor_pagos() is not null then
    return moderacion.error_live('PAGO_AUTOMATICO', 'El pago se confirma solo cuando entra.');
  end if;
  v_error := moderacion.tomar_reserva(p_reserva_id, false);
  if v_error is not null then return v_error; end if;
  update public.live_reservas set pago_reportado_en = coalesce(pago_reportado_en, clock_timestamp())
   where id = p_reserva_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.confirmar_pago_reserva(p_reserva_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_reserva public.live_reservas%rowtype;
  v_orden_id uuid;
begin
  if v_error is not null then return v_error; end if;
  if moderacion.proveedor_pagos() is not null then
    return moderacion.error_live('PAGO_AUTOMATICO', 'El pago se confirma solo cuando entra.');
  end if;
  v_error := moderacion.tomar_reserva(p_reserva_id, true);
  if v_error is not null then return v_error; end if;

  v_orden_id := moderacion.cerrar_venta_reserva(p_reserva_id);
  select * into v_reserva from public.live_reservas where id = p_reserva_id;
  perform moderacion.registrar_actividad_live(v_reserva.live_id, 'producto_vendido', v_reserva.live_producto_id);

  if v_reserva.vendedor_id <> (select auth.uid()) then return jsonb_build_object('ok', true); end if;
  return jsonb_build_object('ok', true, 'orden_id', v_orden_id);
end;
$$;

revoke all on function moderacion.proveedor_pagos(), moderacion.respuesta_pago(public.pagos),
  moderacion.nuevo_pago(uuid, uuid, uuid, uuid, uuid, numeric, text, timestamptz),
  moderacion.cerrar_venta_reserva(uuid), moderacion.acreditar_pago(text, text, numeric, text)
  from public, anon, authenticated, service_role;
revoke all on function public.pagos_activos(), public.crear_pago_reserva(uuid), public.crear_pago_orden(uuid),
  public.simular_pago(uuid) from public, anon, authenticated, service_role;
grant execute on function public.pagos_activos() to anon, authenticated, service_role;
grant execute on function public.crear_pago_reserva(uuid), public.crear_pago_orden(uuid), public.simular_pago(uuid)
  to authenticated, service_role;

-- Realtime solo entrega las columnas que el rol puede leer.
alter publication supabase_realtime add table public.pagos;
