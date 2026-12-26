-- Retención del dinero pagado con QR: entrega con foto, confirmación, liberación a las 24 horas,
-- reclamo, versión del vendedor y resolución de Remata.
-- Orden de candados: moderación, orden, cobro, (reclamo, entrega), pago. Toda función que cambia
-- algo de una orden toma primero su candado, así que las carreras de plazo se resuelven ahí.

create type public.estado_cobro as enum ('retenido', 'frenado', 'por_pagar', 'pagado', 'devuelto');
create type public.estado_reclamo as enum ('abierto', 'cerrado_comprador', 'resuelto_vendedor', 'resuelto_comprador');

-- El dinero del vendedor. Solo existe para órdenes pagadas con QR.
create table public.cobros (
  orden_id uuid primary key references public.ordenes (id) on delete restrict,
  pago_id uuid not null unique references public.pagos (id) on delete restrict,
  vendedor_id uuid not null references public.usuarios (id) on delete restrict,
  monto numeric(12, 2) not null,
  comision numeric(12, 2) not null,
  neto numeric(12, 2) not null check (neto >= 0),
  moneda text not null,
  estado public.estado_cobro not null default 'retenido',
  liberado_en timestamptz,
  pagado_en timestamptz,
  devuelto_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cobros_vendedor_idx on public.cobros (vendedor_id);
create trigger set_cobros_updated_at before update on public.cobros
for each row execute function public.set_updated_at();

create table public.entregas (
  orden_id uuid primary key references public.cobros (orden_id) on delete restrict,
  foto_path text not null,
  registrada_en timestamptz not null,
  libera_en timestamptz not null
);

create table public.reclamos (
  orden_id uuid primary key references public.cobros (orden_id) on delete restrict,
  motivo text not null check (motivo in ('no_llego', 'roto', 'no_es_lo_que_compre', 'falta_algo')),
  texto text not null check (char_length(texto) between 1 and 1000),
  fotos text[] not null default '{}',
  estado public.estado_reclamo not null default 'abierto',
  created_at timestamptz not null,
  vendedor_vence_en timestamptz not null,
  -- Vencido no decide nada: la pantalla lo muestra atrasado.
  remata_vence_en timestamptz not null,
  version_texto text check (char_length(version_texto) between 1 and 1000),
  version_fotos text[] not null default '{}',
  version_en timestamptz,
  resuelto_en timestamptz
);

create table public.reclamo_agregados (
  id uuid primary key default extensions.gen_random_uuid(),
  orden_id uuid not null references public.reclamos (orden_id) on delete restrict,
  texto text not null check (char_length(texto) between 1 and 1000),
  fotos text[] not null default '{}',
  created_at timestamptz not null default clock_timestamp()
);
create index reclamo_agregados_orden_idx on public.reclamo_agregados (orden_id);

-- Lo que ven las dos partes. Quién decidió queda en moderacion.eventos.
create table public.resoluciones (
  orden_id uuid primary key references public.cobros (orden_id) on delete restrict,
  decision text not null check (decision in ('pagar_vendedor', 'devolver_comprador')),
  explicacion text not null check (char_length(explicacion) between 1 and 500),
  created_at timestamptz not null default now()
);

create table moderacion.evidencias (
  path text primary key,
  orden_id uuid not null references public.ordenes (id) on delete restrict,
  usada_en timestamptz not null default now()
);
alter table moderacion.evidencias enable row level security;
revoke all on moderacion.evidencias from public, anon, authenticated, service_role;

alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago'));

alter table public.cobros enable row level security;
revoke all on public.cobros, public.entregas, public.reclamos, public.reclamo_agregados, public.resoluciones
  from public, anon, authenticated;
grant select on public.cobros, public.entregas, public.reclamos, public.reclamo_agregados, public.resoluciones
  to authenticated;
grant select, insert, update, delete on public.cobros, public.entregas, public.reclamos, public.reclamo_agregados,
  public.resoluciones to service_role;

-- El comprador no lee cobros: ahí están la comisión y el neto.
create policy cobros_select on public.cobros for select to authenticated
  using ((select auth.uid()) = vendedor_id or (select public.es_admin_remata()));

do $$
declare
  v_tabla text;
begin
  foreach v_tabla in array array['entregas', 'reclamos', 'reclamo_agregados', 'resoluciones'] loop
    execute format('alter table public.%I enable row level security', v_tabla);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select public.es_admin_remata()) or exists (
         select 1 from public.ordenes o where o.id = %I.orden_id and (select auth.uid()) in (o.comprador_id, o.vendedor_id)))',
      v_tabla || '_select', v_tabla, v_tabla);
  end loop;
  foreach v_tabla in array array['cobros', 'entregas', 'reclamos', 'reclamo_agregados', 'resoluciones'] loop
    execute format(
      'create policy cuenta_remata_habilitada on public.%I as restrictive for all to authenticated using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()))',
      v_tabla);
  end loop;
end;
$$;

-- El cobro nace por trigger y no dentro de acreditar_pago: en un live la orden se crea después
-- de marcar el pago, y así T1 no se toca.
create function moderacion.crear_cobro(p_orden_id uuid) returns void
language sql set search_path = ''
as $$
  insert into public.cobros (orden_id, pago_id, vendedor_id, monto, comision, neto, moneda)
  select o.id, p.id, o.vendedor_id, o.monto, o.comision, greatest(o.monto - o.comision, 0), o.moneda
    from public.ordenes o
    join public.pagos p on p.estado = 'pagado' and (p.orden_id = o.id or p.live_reserva_id = o.live_reserva_id)
   where o.id = p_orden_id
  on conflict (orden_id) do nothing;
$$;

create function moderacion.cobro_de_orden() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.crear_cobro(new.id);
  return new;
end;
$$;
create trigger crear_cobro_live after insert on public.ordenes
for each row when (new.live_reserva_id is not null) execute function moderacion.cobro_de_orden();
create trigger crear_cobro_subasta after update of estado on public.ordenes
for each row when (new.estado = 'pago_confirmado') execute function moderacion.cobro_de_orden();

-- Única salida de la retención hacia el vendedor. T3 engancha acá el envío a su QR.
create function moderacion.liberar_cobro(p_orden_id uuid) returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.cobros set estado = 'por_pagar', liberado_en = clock_timestamp()
   where orden_id = p_orden_id and estado in ('retenido', 'frenado');
  if not found then return false; end if;
  update public.ordenes set estado = 'completada' where id = p_orden_id;
  return true;
end;
$$;

-- Candados de orden y cobro. p_parte: 'comprador', 'vendedor' o null (Remata).
create function moderacion.tomar_cobro(p_orden_id uuid, p_parte text default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_orden public.ordenes%rowtype;
begin
  select * into v_orden from public.ordenes where id = p_orden_id for update;
  if not found or (p_parte = 'comprador' and v_orden.comprador_id is distinct from (select auth.uid()))
     or (p_parte = 'vendedor' and v_orden.vendedor_id is distinct from (select auth.uid())) then
    return moderacion.error_live('ORDEN_NO_ENCONTRADA', 'Orden no encontrada.');
  end if;
  perform 1 from public.cobros where orden_id = p_orden_id for update;
  if not found then
    return moderacion.error_live('SIN_PAGO_QR', 'Esta orden no se pagó con QR.');
  end if;
  return null;
end;
$$;

create function moderacion.limpiar_texto(p_texto text) returns text
language sql immutable set search_path = ''
as $$ select regexp_replace(coalesce(p_texto, ''), '^\s+|\s+$', '', 'g'); $$;

-- Valida las fotos de quien llama y las marca como usadas. Va después de todos los demás rechazos.
create function moderacion.usar_evidencia(p_orden_id uuid, p_fotos text[], p_min integer, p_max integer)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_forma text := '^' || (select auth.uid())::text || '/' || p_orden_id::text
    || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$';
begin
  if cardinality(p_fotos) not between p_min and p_max
     or (select count(distinct f) from unnest(p_fotos) f) <> cardinality(p_fotos)
     or exists (
       select 1 from unnest(p_fotos) f
        where f is null or f !~ v_forma
           or exists (select 1 from moderacion.evidencias e where e.path = f)
           -- Menos de 12 h: la limpieza de huérfanas (24 h) no puede borrarla mientras se usa.
           or not exists (select 1 from storage.objects o where o.bucket_id = 'evidencia-ordenes' and o.name = f
                            and o.created_at > clock_timestamp() - interval '12 hours')
     ) then
    return moderacion.error_live('FOTO_INVALIDA', 'Revisá las fotos y volvé a subirlas.');
  end if;
  insert into moderacion.evidencias (path, orden_id) select f, p_orden_id from unnest(p_fotos) f;
  return null;
end;
$$;

-- Horario acordado por las dos partes.
create function moderacion.horario_acordado(p_orden_id uuid) returns timestamptz
language sql stable set search_path = ''
as $$
  select horario from public.coordinacion_entrega
   where orden_id = p_orden_id and confirmado_comprador_en is not null and confirmado_vendedor_en is not null;
$$;

-- Venta trabada: 7 días pagada, sin entrega ni reclamo y sin un horario acordado por venir.
-- Sin esto, el dinero quedaría retenido para siempre.
create function moderacion.sin_movimiento(p_orden_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.cobros c
     where c.orden_id = p_orden_id and c.estado = 'retenido' and c.created_at <= clock_timestamp() - interval '7 days'
       and not exists (select 1 from public.entregas e where e.orden_id = c.orden_id)
       and not exists (select 1 from public.reclamos r where r.orden_id = c.orden_id)
       and coalesce(moderacion.horario_acordado(c.orden_id) <= clock_timestamp() - interval '1 day', true));
$$;

create function public.registrar_entrega(p_orden_id uuid, p_foto_path text) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
    if v_entrega.foto_path = p_foto_path then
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
  v_error := moderacion.usar_evidencia(p_orden_id, array[p_foto_path], 1, 1);
  if v_error is not null then return v_error; end if;

  v_ahora := clock_timestamp();
  insert into public.entregas (orden_id, foto_path, registrada_en, libera_en)
  values (p_orden_id, p_foto_path, v_ahora, v_ahora + interval '24 hours')
  returning * into v_entrega;
  update public.ordenes set estado = 'entregado' where id = p_orden_id;
  return jsonb_build_object('ok', true, 'estado', 'entregado', 'libera_en', v_entrega.libera_en);
end;
$$;

create function public.confirmar_recepcion(p_orden_id uuid) returns jsonb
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
                      where orden_id = p_orden_id and estado = 'abierto' and motivo = 'no_llego') then
    return moderacion.error_live('SIN_ENTREGA', 'La entrega todavía no está registrada.');
  end if;

  update public.reclamos set estado = 'cerrado_comprador', resuelto_en = clock_timestamp()
   where orden_id = p_orden_id and estado = 'abierto';
  perform moderacion.liberar_cobro(p_orden_id);
  return jsonb_build_object('ok', true, 'estado', 'completada');
end;
$$;

create function public.abrir_reclamo(p_orden_id uuid, p_motivo text, p_texto text, p_fotos text[] default '{}')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_texto text := moderacion.limpiar_texto(p_texto);
  v_fotos text[] := coalesce(p_fotos, '{}');
  v_reclamo public.reclamos%rowtype;
  v_libera_en timestamptz;
  v_ahora timestamptz;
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

  v_ahora := clock_timestamp();
  select libera_en into v_libera_en from public.entregas where orden_id = p_orden_id;
  if found then
    if v_ahora >= v_libera_en then
      return moderacion.error_live('PLAZO_VENCIDO', 'Pasaron las 24 horas para reclamar.');
    end if;
  elsif p_motivo <> 'no_llego' then
    return moderacion.error_live('SIN_ENTREGA', 'Antes de la entrega solo podés avisar que no llegó.');
  -- Sin horario acordado, puede reclamar a los 3 días de haber pagado.
  elsif v_ahora < coalesce(moderacion.horario_acordado(p_orden_id),
      (select created_at + interval '3 days' from public.cobros where orden_id = p_orden_id)) then
    return moderacion.error_live('TODAVIA_NO', 'Todavía no pasó el horario acordado.');
  end if;
  v_error := moderacion.usar_evidencia(p_orden_id, v_fotos, case when p_motivo = 'no_llego' then 0 else 1 end, 5);
  if v_error is not null then return v_error; end if;

  insert into public.reclamos (orden_id, motivo, texto, fotos, created_at, vendedor_vence_en, remata_vence_en)
  values (p_orden_id, p_motivo, v_texto, v_fotos, v_ahora, v_ahora + interval '24 hours', v_ahora + interval '48 hours')
  returning * into v_reclamo;
  update public.cobros set estado = 'frenado' where orden_id = p_orden_id;
  return jsonb_build_object('ok', true, 'vendedor_vence_en', v_reclamo.vendedor_vence_en,
    'remata_vence_en', v_reclamo.remata_vence_en);
end;
$$;

create function public.agregar_info_reclamo(p_orden_id uuid, p_texto text, p_fotos text[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_texto text := moderacion.limpiar_texto(p_texto);
  v_fotos text[] := coalesce(p_fotos, '{}');
  v_estado public.estado_reclamo;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_cobro(p_orden_id, 'comprador');
  if v_error is not null then return v_error; end if;

  select estado into v_estado from public.reclamos where orden_id = p_orden_id;
  if not found then return moderacion.error_live('SIN_RECLAMO', 'No hay un reclamo.'); end if;
  if v_estado <> 'abierto' then return moderacion.error_live('RECLAMO_CERRADO', 'El reclamo ya se cerró.'); end if;
  if char_length(v_texto) not between 1 and 1000 then
    return moderacion.error_live('TEXTO_INVALIDO', 'Escribí hasta 1000 caracteres.');
  end if;
  if exists (select 1 from public.reclamo_agregados
              where orden_id = p_orden_id and texto = v_texto and fotos = v_fotos) then
    return jsonb_build_object('ok', true);
  end if;
  if (select count(*) from public.reclamo_agregados where orden_id = p_orden_id) >= 5 then
    return moderacion.error_live('LIMITE_AGREGADOS', 'Ya no podés agregar más información.');
  end if;
  v_error := moderacion.usar_evidencia(p_orden_id, v_fotos, 0, 5);
  if v_error is not null then return v_error; end if;

  insert into public.reclamo_agregados (orden_id, texto, fotos) values (p_orden_id, v_texto, v_fotos);
  return jsonb_build_object('ok', true);
end;
$$;

create function public.responder_reclamo(p_orden_id uuid, p_texto text, p_fotos text[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_texto text := moderacion.limpiar_texto(p_texto);
  v_fotos text[] := coalesce(p_fotos, '{}');
  v_reclamo public.reclamos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_cobro(p_orden_id, 'vendedor');
  if v_error is not null then return v_error; end if;

  select * into v_reclamo from public.reclamos where orden_id = p_orden_id;
  if not found then return moderacion.error_live('SIN_RECLAMO', 'No hay un reclamo.'); end if;
  if v_reclamo.version_en is not null then
    if v_reclamo.version_texto = v_texto and v_reclamo.version_fotos = v_fotos then
      return jsonb_build_object('ok', true);
    end if;
    return moderacion.error_live('VERSION_YA_ENVIADA', 'Ya mandaste tu versión.');
  end if;
  if v_reclamo.estado <> 'abierto' then
    return moderacion.error_live('RECLAMO_CERRADO', 'El reclamo ya se cerró.');
  end if;
  if clock_timestamp() >= v_reclamo.vendedor_vence_en then
    return moderacion.error_live('PLAZO_VENCIDO', 'Pasó tu plazo para responder.');
  end if;
  if char_length(v_texto) not between 1 and 1000 then
    return moderacion.error_live('TEXTO_INVALIDO', 'Contá tu versión, en hasta 1000 caracteres.');
  end if;
  v_error := moderacion.usar_evidencia(p_orden_id, v_fotos, 0, 5);
  if v_error is not null then return v_error; end if;

  update public.reclamos set version_texto = v_texto, version_fotos = v_fotos, version_en = clock_timestamp()
   where orden_id = p_orden_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Casos: un reclamo abierto, un pago que no se liberó solo porque el vendedor está suspendido,
-- o una venta trabada.
create function public.resolver_caso(p_orden_id uuid, p_decision text, p_explicacion text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_explicacion text := moderacion.limpiar_texto(p_explicacion);
  v_cobro public.cobros%rowtype;
  v_resolucion public.resoluciones%rowtype;
  v_reclamo_estado public.estado_reclamo;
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
  select estado into v_reclamo_estado from public.reclamos where orden_id = p_orden_id;
  if v_reclamo_estado is distinct from 'abierto' and not exists (
    select 1 from public.entregas e join moderacion.cuentas c on c.usuario_id = v_cobro.vendedor_id
     where e.orden_id = p_orden_id and e.libera_en <= clock_timestamp()
  ) and not moderacion.sin_movimiento(p_orden_id) then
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

create function public.marcar_pago_devuelto(p_pago_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_pago public.pagos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés hacer esto.');
  end if;
  select * into v_pago from public.pagos where id = p_pago_id for update;
  if not found then return moderacion.error_live('PAGO_NO_ENCONTRADO', 'Pago no encontrado.'); end if;
  if v_pago.estado = 'devuelto' then return jsonb_build_object('ok', true, 'estado', 'devuelto'); end if;
  if v_pago.estado <> 'a_devolver' then
    return moderacion.error_live('PAGO_NO_DEVOLVIBLE', 'Este pago no está para devolver.');
  end if;
  if v_pago.proveedor <> 'simulado' then
    return moderacion.error_live('PROVEEDOR_NO_SOPORTADO', 'Todavía no se puede devolver con este proveedor.');
  end if;
  update public.pagos set estado = 'devuelto' where id = p_pago_id;
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), p_pago_id, 'pago', 'devuelto', 'Devolución simulada.');
  return jsonb_build_object('ok', true, 'estado', 'devuelto');
end;
$$;

create function public.liberar_cobros_vencidos() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_candidato record;
  v_liberados integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  for v_candidato in
    select c.orden_id from public.cobros c join public.entregas e on e.orden_id = c.orden_id
     where c.estado = 'retenido' and e.libera_en <= clock_timestamp()
       and not exists (select 1 from moderacion.cuentas m where m.usuario_id = c.vendedor_id)
     order by e.libera_en
  loop
    begin
      perform 1 from public.ordenes where id = v_candidato.orden_id for update skip locked;
      if not found then continue; end if;
      -- Releído con el candado: un reclamo que ganó la carrera lo dejó frenado.
      perform 1 from public.cobros where orden_id = v_candidato.orden_id and estado = 'retenido' for update;
      if not found then continue; end if;
      if moderacion.liberar_cobro(v_candidato.orden_id) then v_liberados := v_liberados + 1; end if;
    exception when others then
      raise warning 'liberar_cobros_vencidos: orden % no se pudo liberar: % (SQLSTATE %)',
        v_candidato.orden_id, sqlerrm, sqlstate;
    end;
  end loop;
  return v_liberados;
end;
$$;

create function public.casos_remata() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'casos', coalesce((
    select jsonb_agg(x.caso order by x.desde) from (
      select coalesce(r.created_at, e.libera_en, c.created_at) as desde, jsonb_build_object(
          'tipo', case when r.orden_id is not null then 'reclamo'
                       when e.orden_id is not null then 'vendedor_suspendido' else 'sin_movimiento' end,
          'orden_id', o.id, 'titulo', p.titulo, 'monto', c.monto, 'comision', c.comision, 'neto', c.neto,
          'moneda', c.moneda, 'comprador_nombre', uc.nombre_completo, 'vendedor_nombre', uv.nombre_completo,
          'motivo', r.motivo, 'texto', r.texto, 'fotos', r.fotos, 'creado_en', r.created_at,
          'agregados', coalesce((select jsonb_agg(jsonb_build_object('texto', a.texto, 'fotos', a.fotos,
                          'creado_en', a.created_at) order by a.created_at)
                        from public.reclamo_agregados a where a.orden_id = o.id), '[]'::jsonb),
          'version_texto', r.version_texto, 'version_fotos', r.version_fotos, 'version_en', r.version_en,
          'vendedor_vence_en', r.vendedor_vence_en, 'remata_vence_en', r.remata_vence_en,
          'foto_entrega', e.foto_path, 'entregada_en', e.registrada_en, 'libera_en', e.libera_en,
          'pagado_en', c.created_at, 'modalidad', co.modalidad, 'direccion', co.direccion, 'horario', co.horario) as caso
        from public.cobros c
        join public.ordenes o on o.id = c.orden_id
        join public.productos p on p.id = o.producto_id
        join public.usuarios uc on uc.id = o.comprador_id
        join public.usuarios uv on uv.id = o.vendedor_id
        left join public.reclamos r on r.orden_id = o.id and r.estado = 'abierto'
        left join public.entregas e on e.orden_id = o.id
        left join public.coordinacion_entrega co on co.orden_id = o.id
       where (c.estado = 'frenado' and r.orden_id is not null)
          or (c.estado = 'retenido' and e.libera_en <= clock_timestamp()
              and exists (select 1 from moderacion.cuentas m where m.usuario_id = c.vendedor_id))
          or moderacion.sin_movimiento(c.orden_id)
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

create function public.numeros_remata() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hoy timestamptz := date_trunc('day', now() at time zone 'America/La_Paz') at time zone 'America/La_Paz';
begin
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true,
    'qr_creados', (select count(*) from public.pagos where created_at >= v_hoy),
    'pagados', (select count(*) from public.pagos where pagado_en >= v_hoy),
    'pendientes', (select count(*) from public.pagos where estado = 'pendiente' and vence_en > clock_timestamp()),
    'vencidos', (select count(*) from public.pagos where estado = 'vencido' and created_at >= v_hoy),
    'retenido', (select coalesce(sum(monto), 0) from public.cobros where estado in ('retenido', 'frenado')),
    'por_pagar', (select coalesce(sum(monto), 0) from public.cobros where estado = 'por_pagar'),
    'por_devolver', (select coalesce(sum(monto), 0) from public.pagos where estado = 'a_devolver'));
end;
$$;

-- Evidencia: fotos de entrega, reclamo y versión. Privado; 5 MB como las fotos de producto.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidencia-ordenes', 'evidencia-ordenes', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Sin políticas de UPDATE ni DELETE: nadie pisa, mueve ni borra una foto.
create policy evidencia_subir on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidencia-ordenes'
    and (select public.mi_cuenta_remata_habilitada())
    and name ~ ('^' || (select auth.uid())::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')
  );
create policy evidencia_leer on storage.objects for select to authenticated
  using (
    bucket_id = 'evidencia-ordenes'
    and (
      (select public.es_admin_remata())
      or exists (select 1 from public.ordenes o
                  where o.id::text = split_part(storage.objects.name, '/', 2)
                    and (select auth.uid()) in (o.comprador_id, o.vendedor_id))
    )
  );

-- Como en fotos-productos: el estado y el tope se exigen en la fila que realmente se guarda.
create function moderacion.validar_evidencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_partes text[] := regexp_match(new.name,
    '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/[0-9a-f-]{36}\.jpg$');
  v_usuario uuid := v_partes[1]::uuid;
  v_orden public.ordenes%rowtype;
  v_reclamo public.reclamos%rowtype;
  v_libera_en timestamptz;
  v_puede boolean := false;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  select * into v_orden from public.ordenes where id = v_partes[2]::uuid;
  if found and not exists (select 1 from moderacion.cuentas where usuario_id = v_usuario)
     and exists (select 1 from public.cobros where orden_id = v_orden.id and estado in ('retenido', 'frenado')) then
    select * into v_reclamo from public.reclamos where orden_id = v_orden.id;
    select libera_en into v_libera_en from public.entregas where orden_id = v_orden.id;
    if v_usuario = v_orden.vendedor_id then
      v_puede := case when v_reclamo.orden_id is null
        then v_libera_en is null and v_orden.estado in ('pago_confirmado', 'en_camino')
        else v_reclamo.estado = 'abierto' and v_reclamo.version_en is null
          and clock_timestamp() < v_reclamo.vendedor_vence_en end;
    elsif v_usuario = v_orden.comprador_id then
      v_puede := case when v_reclamo.orden_id is null
        then coalesce(clock_timestamp() < v_libera_en, false)
        else v_reclamo.estado = 'abierto' end;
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
create trigger validar_evidencia before insert on storage.objects
for each row when (new.bucket_id = 'evidencia-ordenes')
execute function moderacion.validar_evidencia();

-- Fotos de más de 24 h que nada usa. Se borran por la API de Storage (falta la tarea en la web).
create function public.evidencia_huerfana(p_limite integer default 100) returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
   where o.bucket_id = 'evidencia-ordenes' and o.created_at < now() - interval '24 hours'
     and not exists (select 1 from moderacion.evidencias e where e.path = o.name)
   order by o.created_at
   limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;

revoke all on function moderacion.crear_cobro(uuid), moderacion.cobro_de_orden(), moderacion.liberar_cobro(uuid),
  moderacion.tomar_cobro(uuid, text), moderacion.limpiar_texto(text),
  moderacion.horario_acordado(uuid), moderacion.sin_movimiento(uuid),
  moderacion.usar_evidencia(uuid, text[], integer, integer), moderacion.validar_evidencia()
  from public, anon, authenticated, service_role;
revoke all on function public.registrar_entrega(uuid, text), public.confirmar_recepcion(uuid),
  public.abrir_reclamo(uuid, text, text, text[]), public.agregar_info_reclamo(uuid, text, text[]),
  public.responder_reclamo(uuid, text, text[]), public.resolver_caso(uuid, text, text),
  public.marcar_pago_devuelto(uuid), public.casos_remata(), public.numeros_remata(),
  public.liberar_cobros_vencidos(), public.evidencia_huerfana(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.registrar_entrega(uuid, text), public.confirmar_recepcion(uuid),
  public.abrir_reclamo(uuid, text, text, text[]), public.agregar_info_reclamo(uuid, text, text[]),
  public.responder_reclamo(uuid, text, text[]), public.resolver_caso(uuid, text, text),
  public.marcar_pago_devuelto(uuid), public.casos_remata(), public.numeros_remata()
  to authenticated, service_role;
grant execute on function public.liberar_cobros_vencidos(), public.evidencia_huerfana(integer) to service_role;

select cron.schedule('liberar-cobros-vencidos', '* * * * *', $$select public.liberar_cobros_vencidos()$$);

alter publication supabase_realtime add table public.cobros, public.entregas, public.reclamos,
  public.reclamo_agregados, public.resoluciones;
