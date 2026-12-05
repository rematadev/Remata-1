-- =============================================================================
-- Coordinación de entrega (S6, CLAUDE.md reglas 2 y 3)
--
-- One coordination row per order. The buyer makes the first proposal
-- (modalidad delivery|pickup, dirección required for delivery, horario in the
-- future). After that either party can counter-propose the horario; only the
-- buyer can set or change modalidad/dirección. Every new proposal clears both
-- confirmations and confirms the proposer. The other party confirms; once both
-- confirmed the row is locked and the order goes to pago_pendiente (payment
-- only after coordination). Writes only through these SECURITY DEFINER RPCs.
-- =============================================================================

do $$ begin
  create type public.modalidad_entrega as enum ('delivery', 'pickup');
exception when duplicate_object then null;
end $$;

create table if not exists public.coordinacion_entrega (
  id uuid primary key default extensions.gen_random_uuid(),
  orden_id uuid not null references public.ordenes (id) on delete cascade,
  modalidad public.modalidad_entrega not null,
  direccion text,
  horario timestamptz not null,
  propuesto_por uuid not null references public.usuarios (id) on delete restrict,
  confirmado_comprador_en timestamptz,
  confirmado_vendedor_en timestamptz,
  -- Bumped by every proposal; confirmar_entrega must name the revision it confirms.
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint coordinacion_entrega_orden_key unique (orden_id),
  constraint coordinacion_entrega_direccion_chk check (
    modalidad <> 'delivery' or (direccion is not null and btrim(direccion) <> '')
  )
);

drop trigger if exists set_coordinacion_entrega_updated_at on public.coordinacion_entrega;
create trigger set_coordinacion_entrega_updated_at
before update on public.coordinacion_entrega
for each row
execute function public.set_updated_at();

-- Only the order's buyer and seller can read it; no insert/update/delete policies.
alter table public.coordinacion_entrega enable row level security;
drop policy if exists "coordinacion_entrega_select_partes" on public.coordinacion_entrega;
create policy "coordinacion_entrega_select_partes" on public.coordinacion_entrega
  for select using (
    exists (
      select 1
        from public.ordenes o
       where o.id = coordinacion_entrega.orden_id
         and (o.comprador_id = auth.uid() or o.vendedor_id = auth.uid())
    )
  );

create or replace function public.proponer_entrega(
  p_orden_id uuid,
  p_modalidad public.modalidad_entrega,
  p_direccion text,
  p_horario timestamptz
)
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
  v_modalidad public.modalidad_entrega;
  v_direccion text;
begin
  if v_usuario_id is null then
    return jsonb_build_object('ok', false, 'error', 'Necesitás iniciar sesión.');
  end if;

  -- Every coordination write locks the order first, which serializes them.
  select * into v_orden from public.ordenes where id = p_orden_id for update;

  if v_orden.id is null or v_usuario_id not in (v_orden.comprador_id, v_orden.vendedor_id) then
    return jsonb_build_object('ok', false, 'error', 'Orden no encontrada.');
  end if;

  v_es_comprador := v_usuario_id = v_orden.comprador_id;

  select * into v_coordinacion from public.coordinacion_entrega where orden_id = p_orden_id;

  if v_coordinacion.id is not null
     and v_coordinacion.confirmado_comprador_en is not null
     and v_coordinacion.confirmado_vendedor_en is not null then
    return jsonb_build_object('ok', false, 'error', 'El horario ya fue confirmado por ambas partes.');
  end if;

  if v_orden.estado not in ('pendiente_coordinacion', 'coordinando') then
    return jsonb_build_object('ok', false, 'error', 'Esta orden ya no se puede coordinar.');
  end if;

  if v_coordinacion.id is null and not v_es_comprador then
    return jsonb_build_object('ok', false, 'error', 'El comprador tiene que hacer la primera propuesta de entrega.');
  end if;

  if p_horario is null or p_horario <= now() then
    return jsonb_build_object('ok', false, 'error', 'El horario tiene que ser en el futuro.');
  end if;

  if not v_es_comprador and (p_modalidad is not null or nullif(btrim(p_direccion), '') is not null) then
    return jsonb_build_object('ok', false, 'error', 'Solo el comprador puede elegir la modalidad y la dirección.');
  end if;

  if v_es_comprador then
    if p_modalidad is null then
      return jsonb_build_object('ok', false, 'error', 'Elegí delivery o pickup.');
    end if;

    v_modalidad := p_modalidad;
    v_direccion := nullif(btrim(p_direccion), '');

    if v_modalidad = 'delivery' and v_direccion is null then
      return jsonb_build_object('ok', false, 'error', 'Ingresá la dirección de entrega.');
    end if;

    if v_modalidad = 'pickup' then
      v_direccion := null;
    end if;
  else
    -- Seller counter-proposal: only the horario changes.
    v_modalidad := v_coordinacion.modalidad;
    v_direccion := v_coordinacion.direccion;
  end if;

  insert into public.coordinacion_entrega (
    orden_id, modalidad, direccion, horario, propuesto_por,
    confirmado_comprador_en, confirmado_vendedor_en
  )
  values (
    p_orden_id, v_modalidad, v_direccion, p_horario, v_usuario_id,
    case when v_es_comprador then now() end,
    case when v_es_comprador then null else now() end
  )
  on conflict (orden_id) do update
     set modalidad = excluded.modalidad,
         direccion = excluded.direccion,
         horario = excluded.horario,
         propuesto_por = excluded.propuesto_por,
         confirmado_comprador_en = excluded.confirmado_comprador_en,
         confirmado_vendedor_en = excluded.confirmado_vendedor_en,
         revision = public.coordinacion_entrega.revision + 1;

  if v_orden.estado = 'pendiente_coordinacion' then
    update public.ordenes set estado = 'coordinando' where id = p_orden_id;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.confirmar_entrega(p_orden_id uuid, p_revision integer)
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
    update public.ordenes set estado = 'pago_pendiente' where id = p_orden_id;
  end if;

  return jsonb_build_object('ok', true, 'confirmado', true);
end;
$$;

revoke all on function public.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz) from public, anon;
grant execute on function public.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz) to authenticated;
revoke all on function public.confirmar_entrega(uuid, integer) from public, anon;
grant execute on function public.confirmar_entrega(uuid, integer) to authenticated;

comment on function public.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz) is
'Propone (o contrapropone) la entrega de una orden como el usuario autenticado. La primera propuesta es del comprador; solo él define modalidad y dirección. Reinicia confirmaciones y confirma al proponente.';
comment on function public.confirmar_entrega(uuid, integer) is
'La parte que no propuso confirma el horario de la revisión que vio. Con ambas confirmaciones la orden pasa a pago_pendiente.';
