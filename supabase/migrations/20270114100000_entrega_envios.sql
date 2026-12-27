-- El envío: el vendedor pide el Yango desde su celular; acá se guarda lo que informa y vence contra la hora elegida.
-- El costo es informativo: no entra a pagos ni a cobros, se le paga directo al repartidor.
-- Orden de candados, como en la retención: moderación, orden, (envío, coordinación), pago.

-- Los horarios que al instalar ya estaban en su última hora, o pasados, no crean envío ni se liberan por él.
create table moderacion.envios_inicio (
  id boolean primary key default true check (id),
  desde timestamptz not null default now() + interval '1 hour'
);
insert into moderacion.envios_inicio default values;
alter table moderacion.envios_inicio enable row level security;
revoke all on moderacion.envios_inicio from public, anon, authenticated, service_role;

create type public.estado_envio as enum
  ('por_cotizar', 'por_aprobar', 'aprobado', 'pedido', 'entregado', 'no_salio', 'fallido', 'cancelado');

-- Un registro por intento de envío.
create table public.envios (
  id uuid primary key default extensions.gen_random_uuid(),
  numero bigint generated always as identity unique,
  orden_id uuid not null references public.ordenes (id) on delete restrict,
  horario timestamptz not null,
  paga text not null check (paga in ('comprador', 'vendedor')),
  estado public.estado_envio not null default 'por_cotizar',
  costo numeric(12, 2) check (costo between 1 and 999),
  moneda text not null default 'BOB',
  -- A quién se le cuenta que el viaje no se hizo.
  falto text check (falto in ('comprador', 'vendedor')),
  costo_en timestamptz,
  aprobado_en timestamptz,
  pedido_en timestamptz,
  cerrado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index envios_orden_activo_idx on public.envios (orden_id)
  where estado in ('por_cotizar', 'por_aprobar', 'aprobado', 'pedido');
create index envios_orden_idx on public.envios (orden_id);
create trigger set_envios_updated_at before update on public.envios
for each row execute function public.set_updated_at();

alter table public.envios enable row level security;
revoke all on public.envios from public, anon, authenticated;
grant select on public.envios to authenticated;
grant select, insert, update, delete on public.envios to service_role;

create policy envios_select_partes on public.envios for select to authenticated
  using (exists (select 1 from public.ordenes o
                  where o.id = envios.orden_id and (select auth.uid()) in (o.comprador_id, o.vendedor_id)));
create policy cuenta_remata_habilitada on public.envios as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

-- Pagada por un dato firme: el estado vuelve a coordinando cuando se libera el horario.
create function moderacion.compra_pagada(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.ordenes o
     where o.id = p_orden_id
       and (o.live_reserva_id is not null
         or exists (select 1 from public.pagos p where p.orden_id = o.id and p.estado = 'pagado')));
$$;

-- Cuántas veces no salió o falló un viaje por culpa de una parte.
create function moderacion.faltas(p_orden_id uuid, p_parte text) returns integer
language sql stable set search_path = ''
as $$ select count(*)::integer from public.envios where orden_id = p_orden_id and falto = p_parte; $$;

-- Quién paga el próximo viaje si el último que salió falló; null si manda la configuración.
create function moderacion.paga_por_falta(p_orden_id uuid) returns text
language sql stable set search_path = ''
as $$
  select case when estado = 'fallido' then falto end from public.envios
   where orden_id = p_orden_id and pedido_en is not null order by numero desc limit 1;
$$;

create function moderacion.liberar_horario(p_orden_id uuid) returns void
language sql set search_path = ''
as $$
  update public.coordinacion_entrega
     set confirmado_comprador_en = null, confirmado_vendedor_en = null, revision = revision + 1
   where orden_id = p_orden_id;
  update public.ordenes set estado = 'coordinando' where id = p_orden_id;
$$;

-- Lo que frena un envío: pago sin entrar, cierre, entrega, reclamo o una cuenta restringida.
create function moderacion.envio_viable(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.ordenes o
     where o.id = p_orden_id
       and (o.estado = 'pago_confirmado' or (o.estado = 'pago_pendiente' and moderacion.proveedor_pagos() is null))
       and not exists (select 1 from public.entregas e where e.orden_id = o.id)
       and not exists (select 1 from public.reclamos r where r.orden_id = o.id and r.estado = 'abierto')
       and not exists (select 1 from moderacion.cuentas c where c.usuario_id in (o.comprador_id, o.vendedor_id)));
$$;

-- Candados de moderación, orden y envío. Null si no existe.
create function moderacion.tomar_envio(p_envio_id uuid) returns public.envios
language plpgsql set search_path = '' as $$
declare
  v_envio public.envios%rowtype;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  perform 1 from public.ordenes where id = (select orden_id from public.envios where id = p_envio_id) for update;
  select * into v_envio from public.envios where id = p_envio_id for update;
  return v_envio;
end;
$$;

create function moderacion.informar_costo_envio(p_envio_id uuid, p_costo numeric, p_ahora timestamptz) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_envio public.envios%rowtype;
begin
  if v_error is not null then return v_error; end if;
  v_envio := moderacion.tomar_envio(p_envio_id);
  if v_envio.id is null or not exists (
    select 1 from public.ordenes where id = v_envio.orden_id and vendedor_id = (select auth.uid())
  ) then
    return moderacion.error_live('ENVIO_NO_ENCONTRADO', 'Envío no encontrado.');
  end if;
  if p_costo is null or p_costo not between 1 and 999 or p_costo <> round(p_costo, 2) then
    return moderacion.error_live('COSTO_INVALIDO', 'Escribí un costo de Bs 1 a Bs 999.');
  end if;
  if v_envio.estado in ('por_aprobar', 'aprobado', 'pedido') and v_envio.costo = p_costo then
    return jsonb_build_object('ok', true, 'estado', v_envio.estado, 'costo', v_envio.costo);
  end if;
  if v_envio.estado not in ('por_cotizar', 'por_aprobar') then
    return moderacion.error_live('ENVIO_NO_COTIZABLE', 'A este envío ya no se le puede cargar el costo.');
  end if;
  if p_ahora >= v_envio.horario then
    return moderacion.error_live('PLAZO_VENCIDO', 'Ya pasó la hora para cargar el costo.');
  end if;
  if not moderacion.envio_viable(v_envio.orden_id) then
    return moderacion.error_live('ORDEN_NO_DISPONIBLE', 'Esta compra no está para enviar.');
  end if;
  update public.envios set estado = 'por_aprobar', costo = p_costo, costo_en = p_ahora
   where id = p_envio_id returning * into v_envio;
  return jsonb_build_object('ok', true, 'estado', v_envio.estado, 'costo', v_envio.costo);
end;
$$;

create function public.informar_costo_envio(p_envio_id uuid, p_costo numeric) returns jsonb
language sql security definer set search_path = ''
as $$ select moderacion.informar_costo_envio(p_envio_id, p_costo, clock_timestamp()); $$;

create function moderacion.informar_envio_pedido(p_envio_id uuid, p_ahora timestamptz) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_envio public.envios%rowtype;
begin
  if v_error is not null then return v_error; end if;
  v_envio := moderacion.tomar_envio(p_envio_id);
  if v_envio.id is null or not exists (
    select 1 from public.ordenes where id = v_envio.orden_id and vendedor_id = (select auth.uid())
  ) then
    return moderacion.error_live('ENVIO_NO_ENCONTRADO', 'Envío no encontrado.');
  end if;
  if v_envio.estado = 'pedido' then return jsonb_build_object('ok', true, 'estado', v_envio.estado); end if;
  if v_envio.estado <> 'aprobado' then
    return moderacion.error_live('ENVIO_NO_PEDIBLE', 'Este envío no está para pedir.');
  end if;
  if p_ahora < v_envio.horario - interval '15 minutes' then
    return moderacion.error_live('TODAVIA_NO', 'El Yango se pide desde 15 minutos antes de la hora.');
  end if;
  if p_ahora >= v_envio.horario + interval '1 hour' then
    return moderacion.error_live('PLAZO_VENCIDO', 'Ya pasó el plazo para pedir el Yango.');
  end if;
  if not moderacion.envio_viable(v_envio.orden_id) then
    return moderacion.error_live('ORDEN_NO_DISPONIBLE', 'Esta compra no está para enviar.');
  end if;
  update public.envios set estado = 'pedido', pedido_en = p_ahora where id = p_envio_id;
  return jsonb_build_object('ok', true, 'estado', 'pedido');
end;
$$;

create function public.informar_envio_pedido(p_envio_id uuid) returns jsonb
language sql security definer set search_path = ''
as $$ select moderacion.informar_envio_pedido(p_envio_id, clock_timestamp()); $$;

-- La tabla de tiempos para una orden ya bloqueada. True si cambió algo.
create function moderacion.avanzar_envio_orden(p_orden_id uuid, p_ahora timestamptz) returns boolean
language plpgsql set search_path = '' as $$
declare
  v_orden public.ordenes%rowtype;
  v_coord public.coordinacion_entrega%rowtype;
  v_envio public.envios%rowtype;
  v_plazo timestamptz;
begin
  select * into v_orden from public.ordenes where id = p_orden_id;
  select * into v_coord from public.coordinacion_entrega
   where orden_id = p_orden_id and confirmado_comprador_en is not null and confirmado_vendedor_en is not null;
  if not found
     or v_orden.estado not in ('pago_pendiente', 'pago_confirmado')
     or exists (select 1 from public.entregas where orden_id = p_orden_id)
     or exists (select 1 from public.reclamos where orden_id = p_orden_id and estado = 'abierto')
     or exists (select 1 from moderacion.cuentas where usuario_id in (v_orden.comprador_id, v_orden.vendedor_id)) then
    return false;
  end if;

  -- Subasta sin pagar una hora antes: se libera, con o sin envío.
  if v_orden.estado = 'pago_pendiente' and moderacion.proveedor_pagos() is not null
     and not moderacion.compra_pagada(p_orden_id) then
    if p_ahora < v_coord.horario - interval '1 hour' then return false; end if;
    update public.envios set estado = 'cancelado', cerrado_en = p_ahora
     where orden_id = p_orden_id and estado in ('por_cotizar', 'por_aprobar', 'aprobado');
    perform moderacion.liberar_horario(p_orden_id);
    -- Un pago que igual entre lo resuelve acreditar_pago.
    update public.pagos set estado = 'anulado' where orden_id = p_orden_id and estado = 'pendiente';
    return true;
  end if;
  if v_coord.modalidad <> 'delivery' or v_coord.paga_envio is null
     or v_coord.horario < (select desde from moderacion.envios_inicio)
     or not moderacion.envio_viable(p_orden_id) then
    return false;
  end if;

  select * into v_envio from public.envios
   where orden_id = p_orden_id and estado in ('por_cotizar', 'por_aprobar', 'aprobado', 'pedido');
  if not found then
    if exists (select 1 from public.envios where orden_id = p_orden_id and estado = 'entregado') then return false; end if;
    -- Tarea atrasada: con el plazo pasado ya no hay envío que crear.
    if p_ahora >= v_coord.horario
       + (case when v_coord.paga_envio = 'vendedor' then interval '1 hour' else interval '0' end) then
      perform moderacion.liberar_horario(p_orden_id);
      return true;
    end if;
    if p_ahora < v_coord.horario - interval '1 hour' then return false; end if;
    insert into public.envios (orden_id, horario, paga, estado)
    values (p_orden_id, v_coord.horario, v_coord.paga_envio,
      (case when v_coord.paga_envio = 'comprador' then 'por_cotizar' else 'aprobado' end)::public.estado_envio);
    return true;
  end if;
  if v_envio.estado = 'pedido' then return false; end if;

  v_plazo := v_envio.horario + case when v_envio.estado = 'aprobado' then interval '1 hour' else interval '0' end;
  if p_ahora < v_plazo then return false; end if;
  -- Con más de 5 minutos de atraso no se sabe si alguien pudo actuar: no se culpa a nadie.
  update public.envios
     set estado = 'no_salio', cerrado_en = p_ahora,
         falto = case
           when p_ahora > v_plazo + interval '5 minutes' then null
           when estado = 'por_aprobar' and costo_en <= horario - interval '15 minutes' then 'comprador'
           else 'vendedor'
         end
   where id = v_envio.id;
  perform moderacion.liberar_horario(p_orden_id);
  return true;
end;
$$;

create function moderacion.avanzar_envios(p_ahora timestamptz) returns integer
language plpgsql set search_path = '' as $$
declare
  v_candidata record;
  v_cambios integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  for v_candidata in
    select o.id from public.ordenes o join public.coordinacion_entrega c on c.orden_id = o.id
     where o.estado in ('pago_pendiente', 'pago_confirmado')
       and c.confirmado_comprador_en is not null and c.confirmado_vendedor_en is not null
       and c.horario <= p_ahora + interval '1 hour'
     order by c.horario
  loop
    begin
      perform 1 from public.ordenes where id = v_candidata.id for update skip locked;
      if not found then continue; end if;
      if moderacion.avanzar_envio_orden(v_candidata.id, p_ahora) then v_cambios := v_cambios + 1; end if;
    exception when others then
      raise warning 'avanzar_envios: orden % no se pudo avanzar: % (SQLSTATE %)',
        v_candidata.id, sqlerrm, sqlstate;
    end;
  end loop;
  return v_cambios;
end;
$$;

create function public.avanzar_envios() returns integer
language sql security definer set search_path = ''
as $$ select moderacion.avanzar_envios(clock_timestamp()); $$;

create function moderacion.aprobar_envio(p_envio_id uuid, p_costo numeric, p_ahora timestamptz) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_envio public.envios%rowtype;
begin
  if v_error is not null then return v_error; end if;
  v_envio := moderacion.tomar_envio(p_envio_id);
  if v_envio.id is null or not exists (
    select 1 from public.ordenes where id = v_envio.orden_id and comprador_id = (select auth.uid())
  ) then
    return moderacion.error_live('ENVIO_NO_ENCONTRADO', 'Envío no encontrado.');
  end if;
  if v_envio.estado in ('aprobado', 'pedido') and v_envio.aprobado_en is not null and v_envio.costo = p_costo then
    return jsonb_build_object('ok', true, 'estado', v_envio.estado, 'costo', v_envio.costo);
  end if;
  if v_envio.estado <> 'por_aprobar' then
    return moderacion.error_live('ENVIO_NO_APROBABLE', 'Este envío ya no espera tu aprobación.');
  end if;
  if p_ahora >= v_envio.horario then
    return moderacion.error_live('PLAZO_VENCIDO', 'Ya pasó la hora para aprobar.');
  end if;
  if p_costo is distinct from v_envio.costo then
    return moderacion.error_live('COSTO_DISTINTO', 'El costo cambió. Revisalo antes de aprobar.');
  end if;
  if not moderacion.envio_viable(v_envio.orden_id) then
    return moderacion.error_live('ORDEN_NO_DISPONIBLE', 'Esta compra no está para enviar.');
  end if;

  update public.envios set estado = 'aprobado', aprobado_en = p_ahora where id = p_envio_id;
  select * into v_envio from public.envios where id = p_envio_id;
  return jsonb_build_object('ok', true, 'estado', v_envio.estado, 'costo', v_envio.costo);
end;
$$;

create function public.aprobar_envio(p_envio_id uuid, p_costo numeric) returns jsonb
language sql security definer set search_path = ''
as $$ select moderacion.aprobar_envio(p_envio_id, p_costo, clock_timestamp()); $$;

create function public.informar_envio_fallido(p_orden_id uuid, p_falto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_orden public.ordenes%rowtype;
  v_envio public.envios%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if p_falto is null or p_falto not in ('comprador', 'vendedor') then
    return moderacion.error_live('FALTO_INVALIDO', 'Elegí quién faltó.');
  end if;
  select * into v_orden from public.ordenes where id = p_orden_id for update;
  if not found or v_orden.vendedor_id <> (select auth.uid()) then
    return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.');
  end if;
  select * into v_envio from public.envios where orden_id = p_orden_id order by numero desc limit 1 for update;
  if v_envio.estado = 'fallido' then
    if v_envio.falto = p_falto then return jsonb_build_object('ok', true, 'estado', 'coordinando'); end if;
    return moderacion.error_live('ENVIO_YA_INFORMADO', 'Este viaje ya se informó.');
  end if;
  if v_envio.estado is distinct from 'pedido' then
    return moderacion.error_live('SIN_ENVIO_PEDIDO', 'No hay un Yango pedido.');
  end if;
  if clock_timestamp() < v_envio.horario then
    return moderacion.error_live('TODAVIA_NO', 'Todavía no es la hora del envío.');
  end if;
  if not moderacion.envio_viable(p_orden_id) then
    return moderacion.error_live('ORDEN_NO_DISPONIBLE', 'Esta compra no está para enviar.');
  end if;
  update public.envios set estado = 'fallido', falto = p_falto, cerrado_en = clock_timestamp() where id = v_envio.id;
  perform moderacion.liberar_horario(p_orden_id);
  return jsonb_build_object('ok', true, 'estado', 'coordinando');
end;
$$;

-- Igual que en entrega_horarios, más: quién paga tras un viaje fallido.
create or replace function public.horarios_disponibles(p_orden_id uuid) returns jsonb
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
    'paga', coalesce(moderacion.paga_por_falta(p_orden_id), v_config.paga),
    'retiro_en_persona', coalesce(v_config.retiro_en_persona, false),
    'horarios', coalesce((select jsonb_agg(h order by h)
      from moderacion.horarios_libres(v_orden.vendedor_id, clock_timestamp()) h), '[]'::jsonb));
end;
$$;

-- Igual que en entrega_horarios, más: una compra ya pagada queda confirmada y paga quien faltó.
create or replace function public.elegir_horario(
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
    case when p_modalidad = 'delivery' then coalesce(moderacion.paga_por_falta(p_orden_id), v_config.paga) end
  )
  on conflict (orden_id) do update
     set modalidad = excluded.modalidad, direccion = excluded.direccion, horario = excluded.horario,
         propuesto_por = excluded.propuesto_por, confirmado_comprador_en = excluded.confirmado_comprador_en,
         confirmado_vendedor_en = excluded.confirmado_vendedor_en, paga_envio = excluded.paga_envio,
         cambiado_por = null, cambiado_en = null, revision = c.revision + 1;

  update public.ordenes
     set estado = (case when moderacion.compra_pagada(p_orden_id)
                        then 'pago_confirmado' else 'pago_pendiente' end)::public.estado_orden
   where id = p_orden_id
  returning estado into v_estado;
  return jsonb_build_object('ok', true, 'horario', p_horario, 'estado', v_estado);
end;
$$;

-- Igual que en entrega_horarios, más: con el Yango pedido no se cambia; antes, se cancela el envío.
create or replace function public.cambiar_horario(p_orden_id uuid, p_horario timestamptz) returns jsonb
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
  if exists (select 1 from public.envios where orden_id = p_orden_id and estado = 'pedido') then
    return moderacion.error_live('ENVIO_PEDIDO', 'El Yango ya está pedido.');
  end if;
  if not exists (select 1 from moderacion.horarios_libres(v_orden.vendedor_id, clock_timestamp()) h where h = p_horario) then
    return moderacion.error_live('HORARIO_NO_DISPONIBLE', 'Ese horario ya no está disponible. Elegí otro.');
  end if;

  update public.envios set estado = 'cancelado', cerrado_en = clock_timestamp()
   where orden_id = p_orden_id and estado in ('por_cotizar', 'por_aprobar', 'aprobado');
  update public.coordinacion_entrega
     set horario = p_horario, confirmado_comprador_en = clock_timestamp(), confirmado_vendedor_en = clock_timestamp(),
         cambiado_por = v_usuario, cambiado_en = clock_timestamp(), revision = revision + 1
   where orden_id = p_orden_id;
  return jsonb_build_object('ok', true, 'horario', p_horario, 'estado', v_orden.estado);
end;
$$;

-- La vía anterior sigue disponible: tampoco puede volver a pedir el pago de una compra pagada.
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
       set estado = (case when moderacion.compra_pagada(p_orden_id)
                          then 'pago_confirmado' else 'pago_pendiente' end)::public.estado_orden
     where id = p_orden_id;
  end if;

  return jsonb_build_object('ok', true, 'confirmado', true);
end;
$$;

-- Igual que en pagos_republicar, salvo la orden con el horario liberado: el pago tardío vale.
create or replace function moderacion.acreditar_pago(p_proveedor text, p_referencia text, p_monto numeric, p_moneda text)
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
    -- Coordinando: se liberó el horario y la orden sigue siendo de quien paga. Nunca dos veces.
    v_vende := v_orden.estado in ('pago_pendiente', 'coordinando')
      and not moderacion.compra_pagada(v_pago.orden_id);
  elsif v_reserva.estado = 'abierta' then
    v_vende := true;
  else
    -- Se lo queda quien pagó solo si nadie más lo compró, lo reservó ni está pujando por él.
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
      -- Subasta con pujas: sigue para quienes pujaron, también si ya terminó con ganador y el cron no la cerró.
      and not coalesce(v_subasta.estado = 'activa' and v_subasta.ganador_id is not null and v_subasta.total_pujas > 0
        and (v_subasta.finaliza_en > clock_timestamp()
          or v_subasta.precio_reserva is null or v_subasta.precio_actual >= v_subasta.precio_reserva), false);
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
    -- Pasar por pago_confirmado crea el cobro. Sin horario, vuelve a coordinando para elegir otro.
    update public.ordenes set estado = 'pago_confirmado' where id = v_pago.orden_id;
    if v_orden.estado = 'coordinando' then
      update public.ordenes set estado = 'coordinando' where id = v_pago.orden_id;
    end if;
    update public.pagos set estado = 'anulado' where orden_id = v_pago.orden_id and estado = 'pendiente';
    v_orden_id := v_pago.orden_id;
  elsif v_vende then
    v_orden_id := moderacion.cerrar_venta_reserva(v_pago.live_reserva_id);
  end if;

  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'estado', v_pago.estado, 'orden_id', v_orden_id));
end;
$$;

revoke all on function moderacion.compra_pagada(uuid), moderacion.faltas(uuid, text),
  moderacion.paga_por_falta(uuid), moderacion.liberar_horario(uuid), moderacion.envio_viable(uuid),
  moderacion.tomar_envio(uuid), moderacion.informar_costo_envio(uuid, numeric, timestamptz),
  moderacion.informar_envio_pedido(uuid, timestamptz), moderacion.avanzar_envio_orden(uuid, timestamptz),
  moderacion.avanzar_envios(timestamptz), moderacion.aprobar_envio(uuid, numeric, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.avanzar_envios(), public.informar_costo_envio(uuid, numeric),
  public.aprobar_envio(uuid, numeric), public.informar_envio_pedido(uuid), public.informar_envio_fallido(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.avanzar_envios() to service_role;
grant execute on function public.informar_costo_envio(uuid, numeric), public.aprobar_envio(uuid, numeric),
  public.informar_envio_pedido(uuid), public.informar_envio_fallido(uuid, text) to authenticated, service_role;

select cron.schedule('avanzar-envios', '* * * * *', $$select public.avanzar_envios()$$);

alter publication supabase_realtime add table public.envios;
