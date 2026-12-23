-- Confirmación del pago: venta, subasta cancelada, avisos a postores y orden sin puja ganadora.

alter table public.ordenes alter column subasta_id drop not null;
alter table public.ordenes add column live_reserva_id uuid references public.live_reservas (id) on delete restrict;
alter table public.ordenes add constraint ordenes_live_reserva_key unique (live_reserva_id);
alter table public.ordenes add constraint ordenes_origen_chk check (num_nonnulls(subasta_id, live_reserva_id) = 1);

create table public.avisos_postores (
  id uuid primary key default extensions.gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  subasta_id uuid not null references public.subastas (id) on delete cascade,
  producto_id uuid not null references public.productos (id) on delete cascade,
  mensaje text not null,
  leido_en timestamptz,
  created_at timestamptz not null default now(),
  constraint avisos_postores_usuario_subasta_key unique (usuario_id, subasta_id)
);

alter table public.avisos_postores enable row level security;
revoke all on public.avisos_postores from public, anon, authenticated;
grant select on public.avisos_postores to authenticated;
grant select, insert, update, delete on public.avisos_postores to service_role;

create policy avisos_postores_select_propio on public.avisos_postores for select to authenticated
  using ((select auth.uid()) = usuario_id);
create policy cuenta_remata_habilitada on public.avisos_postores as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

create function public.marcar_aviso_leido(p_aviso_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
begin
  if v_error is not null then return v_error; end if;
  update public.avisos_postores set leido_en = coalesce(leido_en, clock_timestamp())
   where id = p_aviso_id and usuario_id = auth.uid();
  if not found then return moderacion.error_live('AVISO_NO_ENCONTRADO', 'Aviso no encontrado.'); end if;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.confirmar_pago_reserva(p_reserva_id uuid) returns jsonb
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

  return jsonb_build_object('ok', true, 'orden_id', v_orden_id);
end;
$$;

revoke all on function public.marcar_aviso_leido(uuid), public.confirmar_pago_reserva(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.marcar_aviso_leido(uuid), public.confirmar_pago_reserva(uuid)
  to authenticated, service_role;

-- Igual que en coordinacion_entrega, salvo el estado final de las órdenes de live (ya pagadas).
create or replace function moderacion.confirmar_entrega(p_orden_id uuid, p_revision integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario_id uuid := auth.uid();
  v_orden public.ordenes%rowtype;
  v_coordinacion public.coordinacion_entrega%rowtype;
  v_es_comprador boolean;
begin
  if v_usuario_id is null then
    return jsonb_build_object('ok', false, 'error', 'Necesitás iniciar sesión.');
  end if;

  select * into v_orden from public.ordenes where id = p_orden_id for update;

  if v_orden.id is null or v_usuario_id not in (v_orden.comprador_id, v_orden.vendedor_id) then
    return jsonb_build_object('ok', false, 'error', 'Orden no encontrada.');
  end if;

  v_es_comprador := v_usuario_id = v_orden.comprador_id;

  select * into v_coordinacion from public.coordinacion_entrega where orden_id = p_orden_id;

  if v_coordinacion.id is null then
    return jsonb_build_object('ok', false, 'error', 'Todavía no hay una propuesta de entrega.');
  end if;

  if v_coordinacion.confirmado_comprador_en is not null
     and v_coordinacion.confirmado_vendedor_en is not null then
    return jsonb_build_object('ok', false, 'error', 'El horario ya fue confirmado por ambas partes.');
  end if;

  if v_orden.estado not in ('pendiente_coordinacion', 'coordinando') then
    return jsonb_build_object('ok', false, 'error', 'Esta orden ya no se puede coordinar.');
  end if;

  -- Reject confirming terms the caller never saw (the proposal was replaced).
  if p_revision is null or v_coordinacion.revision <> p_revision then
    return jsonb_build_object('ok', false, 'error', 'La propuesta cambió. Revisá el nuevo horario antes de confirmar.');
  end if;

  if v_coordinacion.propuesto_por = v_usuario_id then
    return jsonb_build_object('ok', false, 'error', 'Ya confirmaste esta propuesta. Falta la otra parte.');
  end if;

  if v_coordinacion.horario <= now() then
    return jsonb_build_object('ok', false, 'error', 'El horario propuesto ya pasó. Proponé uno nuevo.');
  end if;

  update public.coordinacion_entrega
     set confirmado_comprador_en = case when v_es_comprador then now() else confirmado_comprador_en end,
         confirmado_vendedor_en = case when v_es_comprador then confirmado_vendedor_en else now() end
   where id = v_coordinacion.id
  returning * into v_coordinacion;

  -- The proposer is always confirmed, so this normally completes both.
  if v_coordinacion.confirmado_comprador_en is not null
     and v_coordinacion.confirmado_vendedor_en is not null then
    update public.ordenes
       set estado = (case when v_orden.live_reserva_id is null then 'pago_pendiente' else 'pago_confirmado' end)::public.estado_orden
     where id = p_orden_id;
  end if;

  return jsonb_build_object('ok', true, 'confirmado', true);
end;
$$;

alter publication supabase_realtime add table public.avisos_postores;
