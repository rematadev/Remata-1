-- La respuesta a la entrega: "entregado" sin foto, "Sí, me llegó", "Todavía no" y casos de Remata.
-- La plata sale hacia el vendedor solo con el "Sí" del comprador o con una resolución de Remata.
-- Orden de candados: moderación, orden, cobro, (reclamo, entrega, envío), pago.

select cron.unschedule('liberar-cobros-vencidos');
drop function public.liberar_cobros_vencidos();

-- libera_en conserva el nombre pero ya no libera nada: es hasta cuándo se espera la respuesta.
alter table public.entregas alter column foto_path drop not null;

alter table public.reclamos alter column texto drop not null;
alter table public.reclamos add constraint reclamos_texto_obligatorio check (texto is not null or motivo = 'no_llego');

-- Cierra el envío activo: entregado solo si el Yango estaba pedido y la venta vale; si no, cancelado.
create function moderacion.cerrar_envio(p_orden_id uuid, p_entregado boolean) returns void
language sql set search_path = ''
as $$
  update public.envios
     set estado = (case when p_entregado and estado = 'pedido' then 'entregado' else 'cancelado' end)::public.estado_envio,
         cerrado_en = clock_timestamp()
   where orden_id = p_orden_id and estado in ('por_cotizar', 'por_aprobar', 'aprobado', 'pedido');
$$;

-- Marcar entregado. p_fotos null: sin foto.
create function moderacion.entregar(p_orden_id uuid, p_fotos text[]) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_coord public.coordinacion_entrega%rowtype;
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
  if (select estado from public.ordenes where id = p_orden_id) not in ('pago_confirmado', 'en_camino') then
    return moderacion.error_live('ORDEN_NO_ENTREGABLE', 'Primero coordiná la entrega.');
  end if;

  select * into v_coord from public.coordinacion_entrega
   where orden_id = p_orden_id and confirmado_comprador_en is not null and confirmado_vendedor_en is not null;
  if v_coord.modalidad = 'pickup' and clock_timestamp() < v_coord.horario then
    return moderacion.error_live('TODAVIA_NO', 'Todavía no es la hora del retiro.');
  end if;
  -- Sin paga_envio es una coordinación anterior: no tiene envío que pedir.
  if v_coord.modalidad = 'delivery' and v_coord.paga_envio is not null
     and not exists (select 1 from public.envios where orden_id = p_orden_id and estado = 'pedido') then
    return moderacion.error_live('SIN_ENVIO_PEDIDO', 'Primero pedí el Yango y avisá que ya lo pediste.');
  end if;
  if p_fotos is not null then
    v_error := moderacion.usar_evidencia(p_orden_id, p_fotos, 1, 1);
    if v_error is not null then return v_error; end if;
  end if;

  v_ahora := clock_timestamp();
  insert into public.entregas (orden_id, foto_path, registrada_en, libera_en)
  values (p_orden_id, p_fotos[1], v_ahora, v_ahora + interval '24 hours')
  returning * into v_entrega;
  perform moderacion.cerrar_envio(p_orden_id, true);
  update public.ordenes set estado = 'entregado' where id = p_orden_id;
  return jsonb_build_object('ok', true, 'estado', 'entregado', 'libera_en', v_entrega.libera_en);
end;
$$;

create function public.marcar_entregado(p_orden_id uuid) returns jsonb
language sql security definer set search_path = ''
as $$ select moderacion.entregar(p_orden_id, null); $$;

create or replace function public.registrar_entrega(p_orden_id uuid, p_foto_path text) returns jsonb
language sql security definer set search_path = ''
as $$ select moderacion.entregar(p_orden_id, array[p_foto_path]); $$;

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
  if not exists (select 1 from public.entregas where orden_id = p_orden_id)
     and not exists (select 1 from public.reclamos
                      where orden_id = p_orden_id and estado = 'abierto' and motivo = 'no_llego')
     and not exists (select 1 from public.envios where orden_id = p_orden_id and estado = 'pedido')
     and not exists (select 1 from public.coordinacion_entrega
                      where orden_id = p_orden_id and modalidad = 'pickup' and horario <= clock_timestamp()
                        and confirmado_comprador_en is not null and confirmado_vendedor_en is not null) then
    return moderacion.error_live('SIN_ENTREGA', 'La entrega todavía no está registrada.');
  end if;

  update public.reclamos set estado = 'cerrado_comprador', resuelto_en = clock_timestamp()
   where orden_id = p_orden_id and estado = 'abierto';
  perform moderacion.cerrar_envio(p_orden_id, true);
  perform moderacion.liberar_cobro(p_orden_id);
  return jsonb_build_object('ok', true, 'estado', 'completada');
end;
$$;

-- Desde cuándo se puede avisar que no llegó.
create function moderacion.plazo_no_llego(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from public.entregas where orden_id = p_orden_id)
    or exists (
      select 1 from public.cobros c
       where c.orden_id = p_orden_id
         -- Sin horario a los 3 días de pagar; con horario, pasada la hora, o a los 7 días aunque se haya cambiado.
         and (clock_timestamp() >= coalesce(moderacion.horario_acordado(c.orden_id), c.created_at + interval '3 days')
           or clock_timestamp() >= c.created_at + interval '7 days'));
$$;

-- Abre el reclamo y frena la plata. Quien llama ya validó y tiene los candados.
create function moderacion.frenar_cobro(p_orden_id uuid, p_motivo text, p_texto text, p_fotos text[]) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_reclamo public.reclamos%rowtype;
  v_ahora timestamptz := clock_timestamp();
begin
  insert into public.reclamos (orden_id, motivo, texto, fotos, created_at, vendedor_vence_en, remata_vence_en)
  values (p_orden_id, p_motivo, p_texto, p_fotos, v_ahora, v_ahora + interval '24 hours', v_ahora + interval '48 hours')
  returning * into v_reclamo;
  update public.cobros set estado = 'frenado' where orden_id = p_orden_id;
  return jsonb_build_object('ok', true, 'vendedor_vence_en', v_reclamo.vendedor_vence_en,
    'remata_vence_en', v_reclamo.remata_vence_en);
end;
$$;

create function public.informar_no_llego(p_orden_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_reclamo public.reclamos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_cobro(p_orden_id, 'comprador');
  if v_error is not null then return v_error; end if;

  select * into v_reclamo from public.reclamos where orden_id = p_orden_id;
  if v_reclamo.estado = 'abierto' then
    if v_reclamo.motivo = 'no_llego' then
      return jsonb_build_object('ok', true, 'vendedor_vence_en', v_reclamo.vendedor_vence_en,
        'remata_vence_en', v_reclamo.remata_vence_en);
    end if;
    return moderacion.error_live('RECLAMO_YA_EXISTE', 'Esta compra ya tiene un reclamo.');
  end if;
  if (select estado from public.cobros where orden_id = p_orden_id) <> 'retenido' then
    return moderacion.error_live('COBRO_CERRADO', 'Esta compra ya está cerrada.');
  end if;
  if not moderacion.plazo_no_llego(p_orden_id) then
    return moderacion.error_live('TODAVIA_NO', 'Todavía no pasó el horario acordado.');
  end if;
  return moderacion.frenar_cobro(p_orden_id, 'no_llego', null, '{}');
end;
$$;

-- Igual que antes, salvo que ya no vence a las 24 horas y comparte las ventanas de "no llegó".
create or replace function public.abrir_reclamo(p_orden_id uuid, p_motivo text, p_texto text, p_fotos text[] default '{}')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_texto text := moderacion.limpiar_texto(p_texto);
  v_fotos text[] := coalesce(p_fotos, '{}');
  v_reclamo public.reclamos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_cobro(p_orden_id, 'comprador');
  if v_error is not null then return v_error; end if;

  select * into v_reclamo from public.reclamos where orden_id = p_orden_id;
  if found then
    if v_reclamo.motivo = p_motivo and v_reclamo.texto = v_texto and v_reclamo.fotos = v_fotos then
      return jsonb_build_object('ok', true, 'vendedor_vence_en', v_reclamo.vendedor_vence_en,
        'remata_vence_en', v_reclamo.remata_vence_en);
    end if;
    return moderacion.error_live('RECLAMO_YA_EXISTE', 'Esta compra ya tiene un reclamo.');
  end if;
  if (select estado from public.cobros where orden_id = p_orden_id) <> 'retenido' then
    return moderacion.error_live('COBRO_CERRADO', 'Esta compra ya está cerrada.');
  end if;
  if p_motivo is null or p_motivo not in ('no_llego', 'roto', 'no_es_lo_que_compre', 'falta_algo') then
    return moderacion.error_live('MOTIVO_INVALIDO', 'Elegí qué pasó.');
  end if;
  if char_length(v_texto) not between 1 and 1000 then
    return moderacion.error_live('TEXTO_INVALIDO', 'Contá qué pasó, en hasta 1000 caracteres.');
  end if;

  if p_motivo = 'no_llego' then
    if not moderacion.plazo_no_llego(p_orden_id) then
      return moderacion.error_live('TODAVIA_NO', 'Todavía no pasó el horario acordado.');
    end if;
  elsif not exists (select 1 from public.entregas where orden_id = p_orden_id) then
    return moderacion.error_live('SIN_ENTREGA', 'Antes de la entrega solo podés avisar que no llegó.');
  end if;
  v_error := moderacion.usar_evidencia(p_orden_id, v_fotos, case when p_motivo = 'no_llego' then 0 else 1 end, 5);
  if v_error is not null then return v_error; end if;

  return moderacion.frenar_cobro(p_orden_id, p_motivo, v_texto, v_fotos);
end;
$$;

-- Igual que antes, salvo que quien compra sube mientras la plata siga retenida.
create or replace function moderacion.validar_evidencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_partes text[] := regexp_match(new.name,
    '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/[0-9a-f-]{36}\.jpg$');
  v_usuario uuid := v_partes[1]::uuid;
  v_orden public.ordenes%rowtype;
  v_reclamo public.reclamos%rowtype;
  v_entregada boolean;
  v_puede boolean := false;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  select * into v_orden from public.ordenes where id = v_partes[2]::uuid;
  if found and not exists (select 1 from moderacion.cuentas where usuario_id = v_usuario)
     and exists (select 1 from public.cobros where orden_id = v_orden.id and estado in ('retenido', 'frenado')) then
    select * into v_reclamo from public.reclamos where orden_id = v_orden.id;
    v_entregada := exists (select 1 from public.entregas where orden_id = v_orden.id);
    if v_usuario = v_orden.vendedor_id then
      v_puede := case when v_reclamo.orden_id is null
        then not v_entregada and v_orden.estado in ('pago_confirmado', 'en_camino')
        else v_reclamo.estado = 'abierto' and v_reclamo.version_en is null
          and clock_timestamp() < v_reclamo.vendedor_vence_en end;
    elsif v_usuario = v_orden.comprador_id then
      v_puede := case when v_reclamo.orden_id is null then v_entregada else v_reclamo.estado = 'abierto' end;
    end if;
  end if;
  if not coalesce(v_puede, false) then
    raise exception 'No podés subir esta foto.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('remata.evidencia:' || v_usuario::text || '/' || v_orden.id::text, 0));
  if (select count(*) from storage.objects
       where bucket_id = new.bucket_id and name like v_usuario::text || '/' || v_orden.id::text || '/%'
         and name <> new.name) >= 40 then
    raise exception 'Llegaste al límite de fotos de esta orden.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Venta trabada, sin entrega ni reclamo: 7 días pagada sin horario por venir (con un día de margen),
-- 14 aunque lo haya, o un Yango pedido que nadie cerró 24 horas después de la hora.
create or replace function moderacion.sin_movimiento(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.cobros c
     where c.orden_id = p_orden_id and c.estado = 'retenido'
       and not exists (select 1 from public.entregas e where e.orden_id = c.orden_id)
       and not exists (select 1 from public.reclamos r where r.orden_id = c.orden_id)
       and ((c.created_at <= clock_timestamp() - interval '7 days'
             and coalesce(moderacion.horario_acordado(c.orden_id) <= clock_timestamp() - interval '1 day', true))
         or c.created_at <= clock_timestamp() - interval '14 days'
         or exists (select 1 from public.envios v
                     where v.orden_id = c.orden_id and v.estado = 'pedido'
                       and v.horario <= clock_timestamp() - interval '24 hours')));
$$;

-- La única regla de qué es un caso y de qué tipo; null si no hay. La usan el panel y la resolución.
create function moderacion.tipo_caso(p_orden_id uuid) returns text
language sql stable set search_path = ''
as $$
  select case
      when exists (select 1 from public.reclamos r where r.orden_id = c.orden_id and r.estado = 'abierto') then 'reclamo'
      when c.estado <> 'retenido' then null
      when e.libera_en <= clock_timestamp() then
        case when exists (select 1 from moderacion.cuentas m where m.usuario_id = c.vendedor_id)
             then 'vendedor_suspendido' else 'sin_respuesta' end
      when e.orden_id is not null then null
      when greatest(moderacion.faltas(c.orden_id, 'comprador'), moderacion.faltas(c.orden_id, 'vendedor')) >= 2
           and not exists (select 1 from public.envios v where v.orden_id = c.orden_id and v.estado = 'pedido')
        then 'envios_fallidos'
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
  perform moderacion.cerrar_envio(p_orden_id, p_decision = 'pagar_vendedor');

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
          'pagado_en', c.created_at, 'modalidad', co.modalidad, 'direccion', co.direccion, 'horario', co.horario,
          'faltas_comprador', moderacion.faltas(o.id, 'comprador'), 'faltas_vendedor', moderacion.faltas(o.id, 'vendedor'),
          'envios', coalesce((select jsonb_agg(jsonb_build_object('horario', v.horario, 'estado', v.estado,
                          'paga', v.paga, 'costo', v.costo, 'falto', v.falto, 'costo_en', v.costo_en,
                          'aprobado_en', v.aprobado_en, 'pedido_en', v.pedido_en, 'cerrado_en', v.cerrado_en) order by v.numero)
                        from public.envios v where v.orden_id = o.id), '[]'::jsonb)) as caso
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

revoke all on function moderacion.cerrar_envio(uuid, boolean), moderacion.entregar(uuid, text[]),
  moderacion.plazo_no_llego(uuid), moderacion.frenar_cobro(uuid, text, text, text[]), moderacion.tipo_caso(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.marcar_entregado(uuid), public.informar_no_llego(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.marcar_entregado(uuid), public.informar_no_llego(uuid) to authenticated, service_role;
