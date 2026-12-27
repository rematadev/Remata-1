-- Entrega: el vendedor dice qué días y dónde, el comprador elige o coordinan por WhatsApp.
-- Remata ya no interviene en el envío: se va todo lo del costo, quién paga y quién faltó.
-- Orden de candados, como en la retención: moderación, orden, cobro, (reclamo, entrega), pago.

-- ── Retiro de lo anterior ───────────────────────────────────────────────────
select cron.unschedule('avanzar-envios');

drop trigger fijar_envio_gratis on public.ordenes;
drop trigger avisar_cambio_horario on public.coordinacion_entrega;

drop function
  public.vendedores_envio_gratis(uuid[]), moderacion.ofrece_envio_gratis(uuid), moderacion.fijar_envio_gratis(),
  public.avanzar_envios(), moderacion.avanzar_envios(timestamptz), moderacion.avanzar_envio_orden(uuid, timestamptz),
  public.informar_costo_envio(uuid, numeric), moderacion.informar_costo_envio(uuid, numeric, timestamptz),
  public.informar_envio_pedido(uuid), moderacion.informar_envio_pedido(uuid, timestamptz),
  public.aprobar_envio(uuid, numeric), moderacion.aprobar_envio(uuid, numeric, timestamptz),
  public.informar_envio_fallido(uuid, text),
  moderacion.faltas(uuid, text), moderacion.paga_por_falta(uuid), moderacion.envio_viable(uuid),
  moderacion.tomar_envio(uuid), moderacion.cerrar_envio(uuid, boolean), moderacion.liberar_horario(uuid),
  public.guardar_envios(text, text, boolean, jsonb), moderacion.horarios_libres(uuid, timestamptz),
  public.horarios_disponibles(uuid), public.elegir_horario(uuid, public.modalidad_entrega, text, timestamptz),
  public.cambiar_horario(uuid, timestamptz), public.direccion_retiro(uuid);

drop table public.envios, public.envios_franjas, public.envios_config, moderacion.envios_inicio;
drop function moderacion.avisar_envio();
drop type public.estado_envio;
alter table public.ordenes drop column envio_gratis;

-- ── Puntos de entrega ───────────────────────────────────────────────────────
-- dia: 1 lunes a 7 domingo. Horas enteras de Bolivia.
create table public.puntos_entrega (
  id uuid primary key default extensions.gen_random_uuid(),
  vendedor_id uuid not null references public.usuarios (id) on delete cascade,
  dia smallint not null check (dia between 1 and 7),
  desde smallint not null check (desde between 0 and 23),
  hasta smallint not null check (hasta between 1 and 24),
  lugar text not null check (char_length(lugar) between 5 and 120),
  unique (vendedor_id, dia, desde, hasta, lugar),
  check (desde < hasta)
);

alter table public.puntos_entrega enable row level security;
revoke all on public.puntos_entrega from public, anon, authenticated;
grant select on public.puntos_entrega to anon, authenticated;
grant select, insert, update, delete on public.puntos_entrega to service_role;
create policy puntos_entrega_select on public.puntos_entrega for select to anon, authenticated using (true);
create policy cuenta_remata_habilitada on public.puntos_entrega as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

-- ── Coordinación ────────────────────────────────────────────────────────────
-- forma null: nada elegido. modalidad, direccion y el horario de un 'coordinar' son de antes.
alter table public.coordinacion_entrega
  drop column paga_envio,
  alter column modalidad drop not null,
  alter column horario drop not null,
  add column forma text check (forma in ('punto', 'coordinar')),
  add column horario_fin timestamptz,
  add column lugar text;

update public.coordinacion_entrega set forma = 'coordinar'
 where confirmado_comprador_en is not null and confirmado_vendedor_en is not null;

alter table public.coordinacion_entrega add constraint coordinacion_entrega_forma_chk check (
  case when forma = 'punto'
    then horario is not null and horario_fin is not null and horario_fin > horario and lugar is not null
    else horario_fin is null and lugar is null end
);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                  and schemaname = 'public' and tablename = 'coordinacion_entrega') then
    alter publication supabase_realtime add table public.coordinacion_entrega;
  end if;
end;
$$;

create or replace function moderacion.compra_pagada(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.ordenes o
     where o.id = p_orden_id
       and (o.live_reserva_id is not null
         or o.estado in ('pago_confirmado', 'en_camino', 'entregado', 'completada')
         or exists (select 1 from public.pagos p where p.orden_id = o.id and p.estado = 'pagado')));
$$;

-- Sin proveedor de pagos, una subasta se coordina igual: si no, nadie podría.
create function moderacion.entrega_habilitada(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.ordenes o
     where o.id = p_orden_id and o.estado <> 'cancelada'
       and (moderacion.compra_pagada(o.id) or (o.subasta_id is not null and moderacion.proveedor_pagos() is null)));
$$;

-- La única regla de qué fechas se ofrecen: cada punto, una vez.
create function moderacion.entregas_libres(p_vendedor_id uuid, p_ahora timestamptz)
returns table (punto_id uuid, inicio timestamptz, fin timestamptz, lugar text)
language sql stable set search_path = ''
as $$
  select p.id, x.inicio, (d.fecha + make_interval(hours => p.hasta)) at time zone 'America/La_Paz', p.lugar
    from (select (p_ahora at time zone 'America/La_Paz')::date + n as fecha from generate_series(0, 8) n) d
    join public.puntos_entrega p
      on p.vendedor_id = p_vendedor_id and p.dia = extract(isodow from d.fecha)
   cross join lateral (select (d.fecha + make_interval(hours => p.desde)) at time zone 'America/La_Paz' as inicio) x
   where x.inicio >= p_ahora + interval '3 hours' and x.inicio < p_ahora + interval '7 days 3 hours';
$$;

create function public.guardar_puntos_entrega(p_puntos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_invalidos boolean;
begin
  if v_error is not null then return v_error; end if;

  v_invalidos := jsonb_typeof(p_puntos) is distinct from 'array';
  if not v_invalidos then
    v_invalidos := jsonb_array_length(p_puntos) > 14 or exists (
      select 1 from jsonb_array_elements(p_puntos) f
       where not coalesce(
         jsonb_typeof(f->'dia') = 'number' and jsonb_typeof(f->'desde') = 'number' and jsonb_typeof(f->'hasta') = 'number'
         and f->>'dia' ~ '^[1-7]$' and f->>'desde' ~ '^[0-9]{1,2}$' and f->>'hasta' ~ '^[0-9]{1,2}$', false));
  end if;
  -- Los casts van aparte: recién acá todos los valores son números.
  if not v_invalidos then
    v_invalidos := exists (
      select 1 from jsonb_array_elements(p_puntos) f
       where (f->>'hasta')::int > 24 or (f->>'desde')::int >= (f->>'hasta')::int);
  end if;
  if v_invalidos then
    return moderacion.error_live('PUNTOS_INVALIDOS', 'Cargá hasta 14 entregas, con día y horas válidas.');
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_puntos) f
     where jsonb_typeof(f->'lugar') is distinct from 'string'
        or char_length(pg_catalog.regexp_replace(moderacion.limpiar_texto(f->>'lugar'), '\s+', ' ', 'g')) not between 5 and 120
  ) then
    return moderacion.error_live('LUGAR_INVALIDO', 'Escribí el lugar, con 5 a 120 caracteres.');
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_puntos) f
     group by (f->>'dia')::int, (f->>'desde')::int, (f->>'hasta')::int, pg_catalog.regexp_replace(moderacion.limpiar_texto(f->>'lugar'), '\s+', ' ', 'g')
    having count(*) > 1
  ) then
    return moderacion.error_live('PUNTOS_REPETIDOS', 'Hay una entrega repetida.');
  end if;

  -- Dos guardados a la vez no mezclan listas.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.puntos:' || v_usuario::text, 0));
  delete from public.puntos_entrega where vendedor_id = v_usuario;
  insert into public.puntos_entrega (vendedor_id, dia, desde, hasta, lugar)
  select v_usuario, (f->>'dia')::smallint, (f->>'desde')::smallint, (f->>'hasta')::smallint,
         pg_catalog.regexp_replace(moderacion.limpiar_texto(f->>'lugar'), '\s+', ' ', 'g')
    from jsonb_array_elements(p_puntos) f;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.entregas_disponibles(p_orden_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_orden public.ordenes%rowtype;
  v_habilitada boolean;
begin
  if v_error is not null then return v_error; end if;
  select * into v_orden from public.ordenes where id = p_orden_id;
  if not found or (select auth.uid()) not in (v_orden.comprador_id, v_orden.vendedor_id) then
    return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.');
  end if;
  v_habilitada := moderacion.entrega_habilitada(p_orden_id);
  return jsonb_build_object('ok', true, 'habilitada', v_habilitada,
    'entregas', coalesce((
      select jsonb_agg(jsonb_build_object('punto_id', e.punto_id, 'inicio', e.inicio, 'fin', e.fin, 'lugar', e.lugar)
               order by e.inicio, e.fin, e.lugar)
        from moderacion.entregas_libres(v_orden.vendedor_id, clock_timestamp()) e
       where v_habilitada), '[]'::jsonb));
end;
$$;

create function public.elegir_entrega(
  p_orden_id uuid, p_forma text, p_punto_id uuid default null, p_inicio timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_orden public.ordenes%rowtype;
  v_actual public.coordinacion_entrega%rowtype;
  v_punto public.puntos_entrega%rowtype;
  v_inicio timestamptz;
  v_fin timestamptz;
  v_lugar text;
  v_estado public.estado_orden;
begin
  if v_error is not null then return v_error; end if;
  select * into v_orden from public.ordenes where id = p_orden_id for update;
  if not found or v_orden.comprador_id <> v_usuario then
    return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.');
  end if;
  if exists (select 1 from public.entregas where orden_id = p_orden_id) then
    return moderacion.error_live('ENTREGA_YA_REGISTRADA', 'La entrega ya está registrada.');
  end if;
  if v_orden.estado in ('entregado', 'completada', 'cancelada') then
    return moderacion.error_live('ORDEN_CERRADA', 'Esta compra ya está cerrada.');
  end if;
  if exists (select 1 from public.reclamos where orden_id = p_orden_id and estado = 'abierto') then
    return moderacion.error_live('RECLAMO_ABIERTO', 'Esta compra tiene un reclamo.');
  end if;
  if not moderacion.entrega_habilitada(p_orden_id) then
    return moderacion.error_live('NO_DISPONIBLE', 'Primero tenés que pagar la compra.');
  end if;
  if p_forma is null or p_forma not in ('punto', 'coordinar') then
    return moderacion.error_live('FORMA_INVALIDA', 'Elegí cómo querés recibirlo.');
  end if;

  select * into v_actual from public.coordinacion_entrega where orden_id = p_orden_id;
  if p_forma = 'punto' then
    select * into v_punto from public.puntos_entrega where id = p_punto_id and vendedor_id = v_orden.vendedor_id;
    -- Repetir lo ya elegido vale aunque la fecha haya dejado de ofrecerse.
    if v_actual.forma = 'punto' and v_actual.horario = p_inicio and v_actual.lugar = v_punto.lugar
       and v_actual.horario_fin = p_inicio + make_interval(hours => v_punto.hasta - v_punto.desde) then
      return jsonb_build_object('ok', true, 'estado', v_orden.estado);
    end if;
    select e.inicio, e.fin, e.lugar into v_inicio, v_fin, v_lugar
      from moderacion.entregas_libres(v_orden.vendedor_id, clock_timestamp()) e
     where e.punto_id = p_punto_id and e.inicio = p_inicio;
    if not found then
      return moderacion.error_live('ENTREGA_NO_DISPONIBLE', 'Esa entrega ya no está disponible. Elegí otra.');
    end if;
  elsif v_actual.forma = 'coordinar' then
    return jsonb_build_object('ok', true, 'estado', v_orden.estado);
  end if;

  insert into public.coordinacion_entrega as c (
    orden_id, forma, horario, horario_fin, lugar, propuesto_por, confirmado_comprador_en, confirmado_vendedor_en
  )
  values (p_orden_id, p_forma, v_inicio, v_fin, v_lugar, v_usuario, clock_timestamp(), clock_timestamp())
  on conflict (orden_id) do update
     set forma = excluded.forma, horario = excluded.horario, horario_fin = excluded.horario_fin,
         lugar = excluded.lugar, modalidad = null, direccion = null, propuesto_por = excluded.propuesto_por,
         confirmado_comprador_en = excluded.confirmado_comprador_en,
         confirmado_vendedor_en = excluded.confirmado_vendedor_en,
         -- Solo cambiar algo ya elegido avisa a quien vende.
         cambiado_por = case when c.forma is not null then v_usuario end,
         cambiado_en = case when c.forma is not null then clock_timestamp() end,
         revision = c.revision + 1;

  update public.ordenes
     set estado = (case when moderacion.compra_pagada(p_orden_id)
                        then 'pago_confirmado' else 'pago_pendiente' end)::public.estado_orden
   where id = p_orden_id and estado in ('pendiente_coordinacion', 'coordinando');
  select estado into v_estado from public.ordenes where id = p_orden_id;
  return jsonb_build_object('ok', true, 'estado', v_estado);
end;
$$;

-- La única forma de ver el número de la otra persona: el verificado, nunca usuarios.telefono.
create function public.contacto_orden(p_orden_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_orden public.ordenes%rowtype;
  v_otro uuid;
  v_telefono text;
begin
  if v_error is not null then return v_error; end if;
  select * into v_orden from public.ordenes where id = p_orden_id;
  if not found or v_usuario not in (v_orden.comprador_id, v_orden.vendedor_id) then
    return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.');
  end if;
  v_otro := case when v_usuario = v_orden.comprador_id then v_orden.vendedor_id else v_orden.comprador_id end;
  if not moderacion.entrega_habilitada(p_orden_id)
     or exists (select 1 from moderacion.cuentas where usuario_id = v_otro) then
    return moderacion.error_live('NO_DISPONIBLE', 'El contacto no está disponible.');
  end if;
  select regexp_replace(u.phone, '[^0-9]', '', 'g') into v_telefono from auth.users u
   where u.id = v_otro and u.phone_confirmed_at is not null;
  if char_length(v_telefono) = 8 then v_telefono := '591' || v_telefono; end if;
  if v_telefono is null or v_telefono !~ '^591[0-9]{8}$' then
    return moderacion.error_live('SIN_TELEFONO', 'La otra persona no tiene un número verificado.');
  end if;
  return jsonb_build_object('ok', true, 'telefono', v_telefono);
end;
$$;

-- ── Pago: la subasta se paga sin haber elegido la entrega ───────────────────
create or replace function public.crear_pago_orden(p_orden_id uuid) returns jsonb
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
  if v_orden.subasta_id is null or v_orden.estado not in ('pendiente_coordinacion', 'coordinando', 'pago_pendiente')
     or moderacion.compra_pagada(p_orden_id) then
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

-- Igual que en entrega_envios, salvo que la orden paga queda siempre en pago_confirmado.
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
    -- Nunca dos veces.
    v_vende := v_orden.estado in ('pendiente_coordinacion', 'coordinando', 'pago_pendiente')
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
    -- Pasar por pago_confirmado crea el cobro.
    update public.ordenes set estado = 'pago_confirmado' where id = v_pago.orden_id;
    update public.pagos set estado = 'anulado' where orden_id = v_pago.orden_id and estado = 'pendiente';
    v_orden_id := v_pago.orden_id;
  elsif v_vende then
    v_orden_id := moderacion.cerrar_venta_reserva(v_pago.live_reserva_id);
  end if;

  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'estado', v_pago.estado, 'orden_id', v_orden_id));
end;
$$;

-- ── Entrega y respuesta ─────────────────────────────────────────────────────
-- Se marca con la compra pagada, haya elegido o no: la plata no sale sin el "Sí" o Remata.
create or replace function moderacion.entregar(p_orden_id uuid, p_fotos text[]) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_entrega public.entregas%rowtype;
  v_ahora timestamptz;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_cobro(p_orden_id, 'vendedor');
  if v_error is not null then return v_error; end if;

  select * into v_entrega from public.entregas where orden_id = p_orden_id;
  if found then
    if p_fotos is null or v_entrega.foto_path = p_fotos[1] then
      return jsonb_build_object('ok', true, 'estado', 'entregado', 'libera_en', v_entrega.libera_en);
    end if;
    return moderacion.error_live('ENTREGA_YA_REGISTRADA', 'La entrega ya está registrada.');
  end if;
  if (select estado from public.cobros where orden_id = p_orden_id) not in ('retenido', 'frenado') then
    return moderacion.error_live('COBRO_CERRADO', 'Esta venta ya está cerrada.');
  end if;
  if exists (select 1 from public.reclamos where orden_id = p_orden_id) then
    return moderacion.error_live('RECLAMO_ABIERTO', 'Hay un reclamo. Contá tu versión.');
  end if;
  if (select estado from public.ordenes where id = p_orden_id) in ('entregado', 'completada', 'cancelada') then
    return moderacion.error_live('ORDEN_NO_ENTREGABLE', 'Esta venta ya está cerrada.');
  end if;
  if p_fotos is not null then
    v_error := moderacion.usar_evidencia(p_orden_id, p_fotos, 1, 1);
    if v_error is not null then return v_error; end if;
  end if;

  v_ahora := clock_timestamp();
  insert into public.entregas (orden_id, foto_path, registrada_en, libera_en)
  values (p_orden_id, p_fotos[1], v_ahora, v_ahora + interval '24 hours')
  returning * into v_entrega;
  update public.ordenes set estado = 'entregado' where id = p_orden_id;
  return jsonb_build_object('ok', true, 'estado', 'entregado', 'libera_en', v_entrega.libera_en);
end;
$$;

create or replace function public.confirmar_recepcion(p_orden_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_estado public.estado_cobro;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_cobro(p_orden_id, 'comprador');
  if v_error is not null then return v_error; end if;

  select estado into v_estado from public.cobros where orden_id = p_orden_id;
  if v_estado in ('por_pagar', 'pagado') then return jsonb_build_object('ok', true, 'estado', 'completada'); end if;
  if v_estado = 'devuelto' then
    return moderacion.error_live('COBRO_CERRADO', 'Esta compra ya se devolvió.');
  end if;
  -- Sin entrega marcada: con un punto, desde que empieza la franja; con "coordinar", desde que lo eligió.
  if not exists (select 1 from public.entregas where orden_id = p_orden_id)
     and not exists (select 1 from public.reclamos
                      where orden_id = p_orden_id and estado = 'abierto' and motivo = 'no_llego')
     and not exists (select 1 from public.coordinacion_entrega
                      where orden_id = p_orden_id
                        and (forma = 'coordinar' or (forma = 'punto' and horario <= clock_timestamp()))) then
    return moderacion.error_live('SIN_ENTREGA', 'La entrega todavía no está registrada.');
  end if;

  update public.reclamos set estado = 'cerrado_comprador', resuelto_en = clock_timestamp()
   where orden_id = p_orden_id and estado = 'abierto';
  perform moderacion.liberar_cobro(p_orden_id);
  return jsonb_build_object('ok', true, 'estado', 'completada');
end;
$$;

-- El inicio de la franja elegida; null si no eligió un punto.
create or replace function moderacion.horario_acordado(p_orden_id uuid) returns timestamptz
language sql stable set search_path = ''
as $$ select horario from public.coordinacion_entrega where orden_id = p_orden_id and forma = 'punto'; $$;

create or replace function moderacion.plazo_no_llego(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from public.entregas where orden_id = p_orden_id)
    or exists (
      select 1 from public.cobros c
        left join public.coordinacion_entrega e on e.orden_id = c.orden_id and e.forma = 'punto'
       where c.orden_id = p_orden_id
         -- Con un punto, al terminar la franja; si no, a los 3 días de pagar. Siempre, a los 7 días.
         and (clock_timestamp() >= coalesce(e.horario_fin, c.created_at + interval '3 days')
           or clock_timestamp() >= c.created_at + interval '7 days'));
$$;

-- Venta trabada: 14 días pagada sin entrega ni reclamo.
create or replace function moderacion.sin_movimiento(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.cobros c
     where c.orden_id = p_orden_id and c.estado = 'retenido' and c.created_at <= clock_timestamp() - interval '14 days'
       and not exists (select 1 from public.entregas e where e.orden_id = c.orden_id)
       and not exists (select 1 from public.reclamos r where r.orden_id = c.orden_id));
$$;

create or replace function moderacion.tipo_caso(p_orden_id uuid) returns text
language sql stable set search_path = ''
as $$
  select case
      when exists (select 1 from public.reclamos r where r.orden_id = c.orden_id and r.estado = 'abierto') then 'reclamo'
      when c.estado <> 'retenido' then null
      when e.libera_en <= clock_timestamp() then
        case when exists (select 1 from moderacion.cuentas m where m.usuario_id = c.vendedor_id)
             then 'vendedor_suspendido' else 'sin_respuesta' end
      when e.orden_id is not null then null
      when moderacion.sin_movimiento(c.orden_id) then 'sin_movimiento'
    end
    from public.cobros c left join public.entregas e on e.orden_id = c.orden_id
   where c.orden_id = p_orden_id and c.estado in ('retenido', 'frenado');
$$;

create or replace function public.resolver_caso(p_orden_id uuid, p_decision text, p_explicacion text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_explicacion text := moderacion.limpiar_texto(p_explicacion);
  v_cobro public.cobros%rowtype;
  v_resolucion public.resoluciones%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if not public.es_admin_remata() or exists (
    select 1 from public.ordenes where id = p_orden_id and (select auth.uid()) in (comprador_id, vendedor_id)
  ) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés resolver este caso.');
  end if;
  v_error := moderacion.tomar_cobro(p_orden_id);
  if v_error is not null then return v_error; end if;

  select * into v_resolucion from public.resoluciones where orden_id = p_orden_id;
  if found then
    if v_resolucion.decision = p_decision then return jsonb_build_object('ok', true); end if;
    return moderacion.error_live('CASO_CERRADO', 'Este caso ya se resolvió.');
  end if;
  select * into v_cobro from public.cobros where orden_id = p_orden_id;
  if v_cobro.estado not in ('retenido', 'frenado') then
    return moderacion.error_live('CASO_CERRADO', 'Este caso ya se cerró.');
  end if;
  if moderacion.tipo_caso(p_orden_id) is null then
    return moderacion.error_live('SIN_CASO', 'No hay nada para resolver.');
  end if;
  if p_decision is null or p_decision not in ('pagar_vendedor', 'devolver_comprador') then
    return moderacion.error_live('DECISION_INVALIDA', 'Elegí a quién le corresponde el dinero.');
  end if;
  if char_length(v_explicacion) not between 1 and 500 then
    return moderacion.error_live('TEXTO_INVALIDO', 'Escribí una explicación de hasta 500 caracteres.');
  end if;

  insert into public.resoluciones (orden_id, decision, explicacion) values (p_orden_id, p_decision, v_explicacion);
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), p_orden_id, 'orden', p_decision, v_explicacion);
  update public.reclamos
     set estado = (case when p_decision = 'pagar_vendedor' then 'resuelto_vendedor' else 'resuelto_comprador' end)::public.estado_reclamo,
         resuelto_en = clock_timestamp()
   where orden_id = p_orden_id and estado = 'abierto';

  if p_decision = 'pagar_vendedor' then
    perform moderacion.liberar_cobro(p_orden_id);
  else
    update public.cobros set estado = 'devuelto', devuelto_en = clock_timestamp() where orden_id = p_orden_id;
    -- Cancelar la orden no dispara nada más: el producto queda reservado o vendido, fuera de venta.
    update public.ordenes set estado = 'cancelada' where id = p_orden_id;
    update public.pagos set estado = 'a_devolver' where id = v_cobro.pago_id and estado = 'pagado';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.casos_remata() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'casos', coalesce((
    select jsonb_agg(x.caso order by x.desde) from (
      select coalesce(r.created_at, e.libera_en, c.created_at) as desde, jsonb_build_object(
          'tipo', t.tipo,
          'orden_id', o.id, 'titulo', p.titulo, 'monto', c.monto, 'comision', c.comision, 'neto', c.neto,
          'moneda', c.moneda, 'comprador_nombre', uc.nombre_completo, 'vendedor_nombre', uv.nombre_completo,
          'motivo', r.motivo, 'texto', r.texto, 'fotos', r.fotos, 'creado_en', r.created_at,
          'agregados', coalesce((select jsonb_agg(jsonb_build_object('texto', a.texto, 'fotos', a.fotos,
                          'creado_en', a.created_at) order by a.created_at)
                        from public.reclamo_agregados a where a.orden_id = o.id), '[]'::jsonb),
          'version_texto', r.version_texto, 'version_fotos', r.version_fotos, 'version_en', r.version_en,
          'vendedor_vence_en', r.vendedor_vence_en, 'remata_vence_en', r.remata_vence_en,
          'foto_entrega', e.foto_path, 'entregada_en', e.registrada_en, 'libera_en', e.libera_en,
          'pagado_en', c.created_at, 'modalidad', co.modalidad, 'direccion', co.direccion,
          'forma', co.forma, 'horario', co.horario, 'horario_fin', co.horario_fin, 'lugar', co.lugar) as caso
        from public.cobros c
       cross join lateral (select moderacion.tipo_caso(c.orden_id) as tipo) t
        join public.ordenes o on o.id = c.orden_id
        join public.productos p on p.id = o.producto_id
        join public.usuarios uc on uc.id = o.comprador_id
        join public.usuarios uv on uv.id = o.vendedor_id
        left join public.reclamos r on r.orden_id = o.id and r.estado = 'abierto'
        left join public.entregas e on e.orden_id = o.id
        left join public.coordinacion_entrega co on co.orden_id = o.id
       where c.estado in ('retenido', 'frenado') and t.tipo is not null
      union all
      select pg.updated_at, jsonb_build_object(
          'tipo', 'devolucion', 'origen', case when c.pago_id is null then 'pago_tardio' else 'resolucion' end,
          'pago_id', pg.id, 'orden_id', c.orden_id, 'titulo', p.titulo, 'monto', pg.monto, 'moneda', pg.moneda,
          'comprador_nombre', u.nombre_completo, 'creado_en', pg.updated_at)
        from public.pagos pg
        join public.productos p on p.id = pg.producto_id
        join public.usuarios u on u.id = pg.comprador_id
        left join public.cobros c on c.pago_id = pg.id
       where pg.estado = 'a_devolver'
    ) x), '[]'::jsonb));
end;
$$;

-- ── Avisos por teléfono ─────────────────────────────────────────────────────
delete from moderacion.avisos_telefono where tipo in ('costo', 'costo_aprobado', 'sin_envio', 'horario_liberado');
alter table moderacion.avisos_telefono
  drop constraint avisos_telefono_tipo_check,
  add constraint avisos_telefono_tipo_check
    check (tipo in ('recordatorio', 'te_llego', 'reclamo', 'horario_cambiado', 'resuelto'));

create or replace function moderacion.avisar(
  p_orden_id uuid, p_destinatario uuid, p_tipo text, p_clave text, p_datos jsonb,
  p_vence timestamptz, p_ahora timestamptz default clock_timestamp()
) returns void
language plpgsql set search_path = '' as $$
begin
  -- El que alguien puede provocar a propósito para generar gasto.
  if p_tipo = 'horario_cambiado' and (
    select count(*) from moderacion.avisos_telefono
     where orden_id = p_orden_id and tipo = p_tipo and created_at > p_ahora - interval '24 hours'
  ) >= 5 then
    return;
  end if;
  insert into moderacion.avisos_telefono (orden_id, destinatario_id, tipo, clave, datos, vence_en, created_at)
  values (p_orden_id, p_destinatario, p_tipo, p_clave, p_datos, p_vence, p_ahora)
  on conflict (clave) do nothing;
end;
$$;

-- Sin horario en los datos si pasó a "coordinar".
create or replace function moderacion.avisar_cambio_horario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.avisar(o.id, o.vendedor_id, 'horario_cambiado',
      pg_catalog.concat_ws(':', 'horario_cambiado', o.id, new.revision),
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('rol', 'vendedor', 'horario', new.horario,
        'revision', new.revision)),
      coalesce(new.horario, clock_timestamp() + interval '24 hours'))
    from public.ordenes o where o.id = new.orden_id;
  return null;
end;
$$;
create trigger avisar_cambio_horario after update on public.coordinacion_entrega
for each row when (new.cambiado_en is not null and new.cambiado_en is distinct from old.cambiado_en)
execute function moderacion.avisar_cambio_horario();

-- Todavía hay algo que entregar y las dos cuentas pueden actuar.
create function moderacion.entrega_pendiente(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.ordenes o
     where o.id = p_orden_id and o.estado not in ('entregado', 'completada', 'cancelada')
       and moderacion.entrega_habilitada(o.id)
       and not exists (select 1 from public.entregas e where e.orden_id = o.id)
       and not exists (select 1 from public.reclamos r where r.orden_id = o.id and r.estado = 'abierto')
       and not exists (select 1 from moderacion.cuentas c where c.usuario_id in (o.comprador_id, o.vendedor_id)));
$$;

-- A los dos, 1 hora antes del punto elegido. La clave evita repetirlo; pasada la hora ya no se anota.
create function moderacion.recordar_entregas(p_ahora timestamptz) returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  perform moderacion.avisar(o.id, x.usuario_id, 'recordatorio',
      pg_catalog.concat_ws(':', 'recordatorio', o.id, x.usuario_id, extract(epoch from c.horario)),
      pg_catalog.jsonb_build_object('rol', x.rol, 'horario', c.horario), c.horario, p_ahora)
    from public.coordinacion_entrega c
    join public.ordenes o on o.id = c.orden_id
   cross join lateral (values (o.comprador_id, 'comprador'), (o.vendedor_id, 'vendedor')) x(usuario_id, rol)
   where c.forma = 'punto' and c.horario > p_ahora and c.horario <= p_ahora + interval '1 hour'
     and moderacion.entrega_pendiente(o.id);
end;
$$;

create or replace function moderacion.aviso_vigente(p_aviso moderacion.avisos_telefono) returns boolean
language sql stable set search_path = ''
as $$
  select case p_aviso.tipo
    when 'recordatorio' then moderacion.entrega_pendiente(p_aviso.orden_id)
      and moderacion.horario_acordado(p_aviso.orden_id) = (p_aviso.datos->>'horario')::timestamptz
    when 'te_llego' then exists (select 1 from public.cobros c where c.orden_id = p_aviso.orden_id and c.estado = 'retenido')
      and not exists (select 1 from public.reclamos r where r.orden_id = p_aviso.orden_id and r.estado = 'abierto')
    when 'reclamo' then exists (
      select 1 from public.reclamos r
       where r.orden_id = p_aviso.orden_id and r.estado = 'abierto' and r.version_en is null)
    when 'horario_cambiado' then moderacion.entrega_pendiente(p_aviso.orden_id) and exists (
      select 1 from public.coordinacion_entrega c
       where c.orden_id = p_aviso.orden_id and c.revision = (p_aviso.datos->>'revision')::integer)
    when 'resuelto' then true
  end;
$$;

revoke all on function
  moderacion.entrega_habilitada(uuid), moderacion.entregas_libres(uuid, timestamptz),
  moderacion.entrega_pendiente(uuid), moderacion.recordar_entregas(timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.guardar_puntos_entrega(jsonb), public.entregas_disponibles(uuid),
  public.elegir_entrega(uuid, text, uuid, timestamptz), public.contacto_orden(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.guardar_puntos_entrega(jsonb), public.entregas_disponibles(uuid),
  public.elegir_entrega(uuid, text, uuid, timestamptz), public.contacto_orden(uuid)
  to authenticated, service_role;

select cron.schedule('recordar-entregas', '* * * * *', $$select moderacion.recordar_entregas(clock_timestamp())$$);
