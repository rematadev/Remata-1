-- Entrega con horarios: el vendedor configura cuándo entrega, el comprador elige y cualquiera de los dos cambia.
-- Se reutiliza coordinacion_entrega: elegir deja las dos confirmaciones hechas.
-- Orden de candados, como en la retención: moderación y después la orden.

create table public.envios_config (
  vendedor_id uuid primary key references public.usuarios (id) on delete cascade,
  -- Privada: el comprador solo la ve por direccion_retiro().
  direccion_retiro text not null check (char_length(direccion_retiro) between 1 and 200),
  paga text not null check (paga in ('comprador', 'vendedor')),
  retiro_en_persona boolean not null,
  updated_at timestamptz not null default now()
);
create trigger set_envios_config_updated_at before update on public.envios_config
for each row execute function public.set_updated_at();

-- dia: 1 lunes a 7 domingo. Horas enteras de Bolivia; las superposiciones las rechaza guardar_envios.
create table public.envios_franjas (
  vendedor_id uuid not null references public.envios_config (vendedor_id) on delete cascade,
  dia smallint not null check (dia between 1 and 7),
  desde smallint not null check (desde between 0 and 23),
  hasta smallint not null check (hasta between 1 and 24),
  primary key (vendedor_id, dia, desde),
  check (desde < hasta)
);

alter table public.envios_config enable row level security;
alter table public.envios_franjas enable row level security;
revoke all on public.envios_config, public.envios_franjas from public, anon, authenticated;
grant select on public.envios_config, public.envios_franjas to authenticated;
grant select, insert, update, delete on public.envios_config, public.envios_franjas to service_role;

create policy envios_config_select on public.envios_config for select to authenticated
  using (vendedor_id = (select auth.uid()));
create policy envios_franjas_select on public.envios_franjas for select to authenticated
  using (vendedor_id = (select auth.uid()));
create policy cuenta_remata_habilitada on public.envios_config as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));
create policy cuenta_remata_habilitada on public.envios_franjas as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

-- paga_envio queda fijo al elegir: cambiar la configuración no toca entregas ya agendadas.
alter table public.coordinacion_entrega
  add column paga_envio text check (paga_envio in ('comprador', 'vendedor')),
  add column cambiado_por uuid references public.usuarios (id) on delete restrict,
  add column cambiado_en timestamptz;

-- La única regla de disponibilidad: bloques de una hora, de 3 horas a 7 días desde p_ahora.
create function moderacion.horarios_libres(p_vendedor_id uuid, p_ahora timestamptz) returns setof timestamptz
language sql stable set search_path = ''
as $$
  select x.horario
    from (select (p_ahora at time zone 'America/La_Paz')::date + n as fecha from generate_series(0, 7) n) d
    join public.envios_franjas f
      on f.vendedor_id = p_vendedor_id and f.dia = extract(isodow from d.fecha)
   cross join lateral generate_series(f.desde, f.hasta - 1) h
   cross join lateral (select (d.fecha + make_time(h, 0, 0)) at time zone 'America/La_Paz' as horario) x
   where x.horario >= p_ahora + interval '3 hours' and x.horario <= p_ahora + interval '7 days'
   order by x.horario;
$$;

create function public.guardar_envios(p_direccion_retiro text, p_paga text, p_retiro_en_persona boolean, p_franjas jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_direccion text := moderacion.limpiar_texto(p_direccion_retiro);
  v_usuario uuid := (select auth.uid());
  v_invalidas boolean;
begin
  if v_error is not null then return v_error; end if;
  if char_length(v_direccion) not between 1 and 200 then
    return moderacion.error_live('DIRECCION_INVALIDA', 'Escribí la dirección de retiro, en hasta 200 caracteres.');
  end if;
  if p_paga is null or p_paga not in ('comprador', 'vendedor') then
    return moderacion.error_live('PAGA_INVALIDA', 'Elegí quién paga el envío.');
  end if;
  if p_retiro_en_persona is null then
    return moderacion.error_live('RETIRO_INVALIDO', 'Elegí si se puede retirar en persona.');
  end if;

  v_invalidas := jsonb_typeof(p_franjas) is distinct from 'array';
  if not v_invalidas then
    v_invalidas := jsonb_array_length(p_franjas) not between 1 and 21 or exists (
      select 1 from jsonb_array_elements(p_franjas) f
       where not coalesce(
         jsonb_typeof(f->'dia') = 'number' and jsonb_typeof(f->'desde') = 'number' and jsonb_typeof(f->'hasta') = 'number'
         and f->>'dia' ~ '^[1-7]$' and f->>'desde' ~ '^[0-9]{1,2}$' and f->>'hasta' ~ '^[0-9]{1,2}$', false));
  end if;
  -- Los casts van aparte: recién acá todos los valores son números.
  if not v_invalidas then
    v_invalidas := exists (
      select 1 from jsonb_array_elements(p_franjas) f
       where (f->>'hasta')::int > 24 or (f->>'desde')::int >= (f->>'hasta')::int);
  end if;
  if v_invalidas then
    return moderacion.error_live('FRANJAS_INVALIDAS', 'Cargá entre 1 y 21 horarios válidos, en horas enteras.');
  end if;
  if exists (
    select 1
      from jsonb_array_elements(p_franjas) with ordinality a(f, i)
      join jsonb_array_elements(p_franjas) with ordinality b(f, i) on a.i < b.i
     where (a.f->>'dia')::int = (b.f->>'dia')::int
       and (a.f->>'desde')::int < (b.f->>'hasta')::int and (b.f->>'desde')::int < (a.f->>'hasta')::int
  ) then
    return moderacion.error_live('FRANJAS_SUPERPUESTAS', 'Hay horarios que se superponen el mismo día.');
  end if;

  -- El upsert bloquea la fila del vendedor: dos guardados no mezclan franjas.
  insert into public.envios_config (vendedor_id, direccion_retiro, paga, retiro_en_persona)
  values (v_usuario, v_direccion, p_paga, p_retiro_en_persona)
  on conflict (vendedor_id) do update
     set direccion_retiro = excluded.direccion_retiro, paga = excluded.paga,
         retiro_en_persona = excluded.retiro_en_persona;
  delete from public.envios_franjas where vendedor_id = v_usuario;
  insert into public.envios_franjas (vendedor_id, dia, desde, hasta)
  select v_usuario, (f->>'dia')::smallint, (f->>'desde')::smallint, (f->>'hasta')::smallint
    from jsonb_array_elements(p_franjas) f;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.horarios_disponibles(p_orden_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_orden public.ordenes%rowtype;
  v_config public.envios_config%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_orden from public.ordenes where id = p_orden_id;
  if not found or (select auth.uid()) not in (v_orden.comprador_id, v_orden.vendedor_id) then
    return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.');
  end if;
  select * into v_config from public.envios_config where vendedor_id = v_orden.vendedor_id;
  return jsonb_build_object('ok', true,
    'configurado', v_config.vendedor_id is not null,
    'paga', v_config.paga,
    'retiro_en_persona', coalesce(v_config.retiro_en_persona, false),
    'horarios', coalesce((select jsonb_agg(h order by h)
      from moderacion.horarios_libres(v_orden.vendedor_id, clock_timestamp()) h), '[]'::jsonb));
end;
$$;

create function public.elegir_horario(
  p_orden_id uuid, p_modalidad public.modalidad_entrega, p_direccion text, p_horario timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_orden public.ordenes%rowtype;
  v_config public.envios_config%rowtype;
  v_actual public.coordinacion_entrega%rowtype;
  v_direccion text := case when p_modalidad = 'delivery' then moderacion.limpiar_texto(p_direccion) end;
  v_estado public.estado_orden;
begin
  if v_error is not null then return v_error; end if;
  select * into v_orden from public.ordenes where id = p_orden_id for update;
  if not found or v_orden.comprador_id <> v_usuario then
    return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.');
  end if;
  if exists (select 1 from public.reclamos where orden_id = p_orden_id and estado = 'abierto') then
    return moderacion.error_live('RECLAMO_ABIERTO', 'Esta compra tiene un reclamo.');
  end if;

  select * into v_actual from public.coordinacion_entrega where orden_id = p_orden_id;
  if v_actual.confirmado_comprador_en is not null and v_actual.confirmado_vendedor_en is not null then
    if v_orden.estado in ('pago_pendiente', 'pago_confirmado') and v_actual.modalidad = p_modalidad
       and v_actual.horario = p_horario and v_actual.direccion is not distinct from v_direccion then
      return jsonb_build_object('ok', true, 'horario', v_actual.horario, 'estado', v_orden.estado);
    end if;
    if v_orden.estado in ('pendiente_coordinacion', 'coordinando', 'pago_pendiente', 'pago_confirmado') then
      return moderacion.error_live('HORARIO_YA_ELEGIDO', 'Ya hay un horario. Podés cambiarlo.');
    end if;
  end if;
  if v_orden.estado not in ('pendiente_coordinacion', 'coordinando') then
    return moderacion.error_live('ORDEN_NO_COORDINABLE', 'Esta orden ya no se puede coordinar.');
  end if;
  if p_modalidad is null then
    return moderacion.error_live('MODALIDAD_INVALIDA', 'Elegí envío o retiro en persona.');
  end if;
  if p_modalidad = 'delivery' and char_length(v_direccion) not between 1 and 200 then
    return moderacion.error_live('DIRECCION_INVALIDA', 'Escribí la dirección de entrega, en hasta 200 caracteres.');
  end if;

  select * into v_config from public.envios_config where vendedor_id = v_orden.vendedor_id;
  if not found then
    return moderacion.error_live('SIN_HORARIOS', 'Quien vende todavía no cargó sus horarios.');
  end if;
  if p_modalidad = 'pickup' and not v_config.retiro_en_persona then
    return moderacion.error_live('RETIRO_NO_DISPONIBLE', 'No se puede retirar en persona.');
  end if;
  if not exists (select 1 from moderacion.horarios_libres(v_orden.vendedor_id, clock_timestamp()) h where h = p_horario) then
    return moderacion.error_live('HORARIO_NO_DISPONIBLE', 'Ese horario ya no está disponible. Elegí otro.');
  end if;

  insert into public.coordinacion_entrega as c (
    orden_id, modalidad, direccion, horario, propuesto_por, confirmado_comprador_en, confirmado_vendedor_en, paga_envio
  )
  values (
    p_orden_id, p_modalidad, v_direccion, p_horario, v_usuario, clock_timestamp(), clock_timestamp(),
    case when p_modalidad = 'delivery' then v_config.paga end
  )
  on conflict (orden_id) do update
     set modalidad = excluded.modalidad, direccion = excluded.direccion, horario = excluded.horario,
         propuesto_por = excluded.propuesto_por, confirmado_comprador_en = excluded.confirmado_comprador_en,
         confirmado_vendedor_en = excluded.confirmado_vendedor_en, paga_envio = excluded.paga_envio,
         cambiado_por = null, cambiado_en = null, revision = c.revision + 1;

  -- Una venta de live ya está pagada.
  update public.ordenes
     set estado = (case when live_reserva_id is null then 'pago_pendiente' else 'pago_confirmado' end)::public.estado_orden
   where id = p_orden_id
  returning estado into v_estado;
  return jsonb_build_object('ok', true, 'horario', p_horario, 'estado', v_estado);
end;
$$;

create function public.cambiar_horario(p_orden_id uuid, p_horario timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_orden public.ordenes%rowtype;
  v_actual public.coordinacion_entrega%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_orden from public.ordenes where id = p_orden_id for update;
  if not found or v_usuario not in (v_orden.comprador_id, v_orden.vendedor_id) then
    return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.');
  end if;
  if exists (select 1 from public.entregas where orden_id = p_orden_id) then
    return moderacion.error_live('ENTREGA_YA_REGISTRADA', 'La entrega ya está registrada.');
  end if;
  if exists (select 1 from public.reclamos where orden_id = p_orden_id and estado = 'abierto') then
    return moderacion.error_live('RECLAMO_ABIERTO', 'Esta compra tiene un reclamo.');
  end if;
  if v_orden.estado in ('entregado', 'completada', 'cancelada') then
    return moderacion.error_live('ORDEN_CERRADA', 'Esta compra ya está cerrada.');
  end if;
  if v_orden.estado = 'en_camino' then
    return moderacion.error_live('ORDEN_EN_CAMINO', 'El paquete ya está en camino.');
  end if;

  select * into v_actual from public.coordinacion_entrega where orden_id = p_orden_id;
  if v_actual.confirmado_comprador_en is null or v_actual.confirmado_vendedor_en is null then
    return moderacion.error_live('SIN_HORARIO', 'Todavía no hay un horario acordado.');
  end if;
  if v_actual.horario <= clock_timestamp() then
    return moderacion.error_live('HORARIO_EMPEZADO', 'Ese horario ya empezó.');
  end if;
  if v_actual.horario = p_horario then
    return jsonb_build_object('ok', true, 'horario', v_actual.horario, 'estado', v_orden.estado);
  end if;
  if not exists (select 1 from moderacion.horarios_libres(v_orden.vendedor_id, clock_timestamp()) h where h = p_horario) then
    return moderacion.error_live('HORARIO_NO_DISPONIBLE', 'Ese horario ya no está disponible. Elegí otro.');
  end if;

  update public.coordinacion_entrega
     set horario = p_horario, confirmado_comprador_en = clock_timestamp(), confirmado_vendedor_en = clock_timestamp(),
         cambiado_por = v_usuario, cambiado_en = clock_timestamp(), revision = revision + 1
   where orden_id = p_orden_id;
  return jsonb_build_object('ok', true, 'horario', p_horario, 'estado', v_orden.estado);
end;
$$;

-- La dirección de retiro, solo para quien compra, retira en persona y ya pagó.
create function public.direccion_retiro(p_orden_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_orden public.ordenes%rowtype;
  v_direccion text;
begin
  if v_error is not null then return v_error; end if;
  select * into v_orden from public.ordenes where id = p_orden_id;
  if not found or v_orden.comprador_id <> (select auth.uid()) then
    return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.');
  end if;
  if v_orden.estado <> 'cancelada'
     and (v_orden.live_reserva_id is not null
       or v_orden.estado in ('pago_confirmado', 'en_camino', 'entregado', 'completada'))
     and exists (select 1 from public.coordinacion_entrega
                  where orden_id = p_orden_id and modalidad = 'pickup'
                    and confirmado_comprador_en is not null and confirmado_vendedor_en is not null) then
    select direccion_retiro into v_direccion from public.envios_config where vendedor_id = v_orden.vendedor_id;
  end if;
  if v_direccion is null then
    return moderacion.error_live('NO_DISPONIBLE', 'La dirección se muestra cuando retirás en persona y ya pagaste.');
  end if;
  return jsonb_build_object('ok', true, 'direccion', v_direccion);
end;
$$;

revoke all on function moderacion.horarios_libres(uuid, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.guardar_envios(text, text, boolean, jsonb), public.horarios_disponibles(uuid),
  public.elegir_horario(uuid, public.modalidad_entrega, text, timestamptz),
  public.cambiar_horario(uuid, timestamptz), public.direccion_retiro(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.guardar_envios(text, text, boolean, jsonb), public.horarios_disponibles(uuid),
  public.elegir_horario(uuid, public.modalidad_entrega, text, timestamptz),
  public.cambiar_horario(uuid, timestamptz), public.direccion_retiro(uuid)
  to authenticated, service_role;
