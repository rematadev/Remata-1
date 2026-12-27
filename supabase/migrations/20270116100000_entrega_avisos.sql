-- Avisos por teléfono: la base anota qué avisar, a quién y hasta cuándo sirve; la web escribe el texto y
-- manda el SMS (POST /api/avisos/telefono). Se activa cargando dos secretos en Supabase Vault:
--   avisos_telefono_url     URL completa del endpoint de avisos de la web desplegada
--   avisos_telefono_secret  el mismo valor que AVISOS_TELEFONO_SECRET en la web (32+ caracteres)
-- Los candados de la bandeja se toman al final: moderación, orden, cobro, (reclamo, entrega, envío), pago.

-- Sin teléfono, dirección ni nombres: eso se lee recién al tomar el aviso.
create table moderacion.avisos_telefono (
  id uuid primary key default extensions.gen_random_uuid(),
  destinatario_id uuid not null references public.usuarios (id) on delete cascade,
  orden_id uuid not null references public.ordenes (id) on delete cascade,
  tipo text not null check (tipo in ('recordatorio', 'costo', 'costo_aprobado', 'te_llego', 'reclamo',
    'sin_envio', 'horario_liberado', 'horario_cambiado', 'resuelto')),
  clave text not null unique,
  datos jsonb not null default '{}',
  vence_en timestamptz not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviado', 'descartado', 'fallido')),
  intentos integer not null default 0,
  tomado_en timestamptz,
  token uuid,
  enviado_en timestamptz,
  codigo text check (char_length(codigo) <= 40),
  created_at timestamptz not null default now()
);
create index avisos_telefono_pendientes_idx on moderacion.avisos_telefono (vence_en) where estado = 'pendiente';
create index avisos_telefono_orden_idx on moderacion.avisos_telefono (orden_id, tipo, created_at);
alter table moderacion.avisos_telefono enable row level security;
revoke all on moderacion.avisos_telefono from public, anon, authenticated, service_role;

-- La única forma de anotar un aviso. La clave evita repetirlo.
create function moderacion.avisar(
  p_orden_id uuid, p_destinatario uuid, p_tipo text, p_clave text, p_datos jsonb,
  p_vence timestamptz, p_ahora timestamptz default clock_timestamp()
) returns void
language plpgsql set search_path = '' as $$
begin
  -- Los que alguien puede provocar a propósito para generar gasto.
  if p_tipo in ('costo', 'horario_cambiado') and (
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

create function moderacion.avisar_envio() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_orden public.ordenes%rowtype;
begin
  select * into v_orden from public.ordenes where id = new.orden_id;
  if new.estado = 'por_aprobar' and (old.estado <> 'por_aprobar' or old.costo is distinct from new.costo) then
    perform moderacion.avisar(new.orden_id, v_orden.comprador_id, 'costo',
      pg_catalog.concat_ws(':', 'costo', new.id, extract(epoch from new.costo_en), new.costo),
      pg_catalog.jsonb_build_object('rol', 'comprador', 'horario', new.horario, 'costo', new.costo, 'envio_id', new.id),
      new.horario);
  elsif new.estado = 'aprobado' and old.estado = 'por_aprobar' then
    perform moderacion.avisar(new.orden_id, v_orden.vendedor_id, 'costo_aprobado',
      pg_catalog.concat_ws(':', 'costo_aprobado', new.id),
      pg_catalog.jsonb_build_object('rol', 'vendedor', 'horario', new.horario, 'envio_id', new.id),
      new.horario + interval '1 hour');
  elsif new.estado in ('no_salio', 'fallido') and old.estado <> new.estado then
    perform moderacion.avisar(new.orden_id, x.usuario_id, 'sin_envio',
        pg_catalog.concat_ws(':', 'sin_envio', new.id, x.usuario_id),
        pg_catalog.jsonb_build_object('rol', x.rol), new.cerrado_en + interval '12 hours')
      from (values (v_orden.comprador_id, 'comprador'), (v_orden.vendedor_id, 'vendedor')) x(usuario_id, rol)
     where new.estado = 'no_salio' or x.rol = 'comprador';
  end if;
  return null;
end;
$$;
create trigger avisar_envio after update of estado, costo on public.envios
for each row execute function moderacion.avisar_envio();

create function moderacion.avisar_entrega() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.avisar(o.id, o.comprador_id, 'te_llego', pg_catalog.concat_ws(':', 'te_llego', o.id),
      pg_catalog.jsonb_build_object('rol', 'comprador'), new.libera_en)
    from public.ordenes o where o.id = new.orden_id;
  return null;
end;
$$;
create trigger avisar_entrega after insert on public.entregas
for each row execute function moderacion.avisar_entrega();

create function moderacion.avisar_reclamo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.avisar(o.id, o.vendedor_id, 'reclamo', pg_catalog.concat_ws(':', 'reclamo', o.id),
      pg_catalog.jsonb_build_object('rol', 'vendedor'), new.vendedor_vence_en)
    from public.ordenes o where o.id = new.orden_id;
  return null;
end;
$$;
create trigger avisar_reclamo after insert on public.reclamos
for each row when (new.estado = 'abierto') execute function moderacion.avisar_reclamo();

create function moderacion.avisar_resolucion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.avisar(o.id, x.usuario_id, 'resuelto',
      pg_catalog.concat_ws(':', 'resuelto', o.id, x.usuario_id),
      pg_catalog.jsonb_build_object('rol', x.rol), clock_timestamp() + interval '24 hours')
    from public.ordenes o
   cross join lateral (values (o.comprador_id, 'comprador'), (o.vendedor_id, 'vendedor')) x(usuario_id, rol)
   where o.id = new.orden_id;
  return null;
end;
$$;
create trigger avisar_resolucion after insert on public.resoluciones
for each row execute function moderacion.avisar_resolucion();

-- Solo cambiar_horario mueve cambiado_en: elegir lo borra y liberar no lo toca.
create function moderacion.avisar_cambio_horario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.avisar(o.id,
      case when new.cambiado_por = o.comprador_id then o.vendedor_id else o.comprador_id end, 'horario_cambiado',
      pg_catalog.concat_ws(':', 'horario_cambiado', o.id, extract(epoch from new.horario), new.revision),
      pg_catalog.jsonb_build_object('rol', case when new.cambiado_por = o.comprador_id then 'vendedor' else 'comprador' end,
        'horario', new.horario, 'revision', new.revision),
      new.horario)
    from public.ordenes o where o.id = new.orden_id;
  return null;
end;
$$;
create trigger avisar_cambio_horario after update on public.coordinacion_entrega
for each row when (new.cambiado_en is not null and new.cambiado_en is distinct from old.cambiado_en
  and new.horario is distinct from old.horario)
execute function moderacion.avisar_cambio_horario();

-- Igual que en entrega_envios, más los avisos que no dejan rastro en ninguna fila: recordatorio, horario
-- liberado y envío que la tarea ya no llegó a crear. True si cambió el envío o el horario.
create or replace function moderacion.avanzar_envio_orden(p_orden_id uuid, p_ahora timestamptz) returns boolean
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
    perform moderacion.avisar(p_orden_id, v_orden.comprador_id, 'horario_liberado',
      pg_catalog.concat_ws(':', 'horario_liberado', p_orden_id, extract(epoch from v_coord.horario)),
      pg_catalog.jsonb_build_object('rol', 'comprador', 'horario', v_coord.horario),
      p_ahora + interval '12 hours', p_ahora);
    return true;
  end if;

  -- El recordatorio vale también con retiro en persona, así que va antes del corte de los envíos.
  if p_ahora >= v_coord.horario - interval '1 hour' and p_ahora < v_coord.horario
     and v_coord.horario >= (select desde from moderacion.envios_inicio)
     and moderacion.envio_viable(p_orden_id) then
    perform moderacion.avisar(p_orden_id, x.usuario_id, 'recordatorio',
        pg_catalog.concat_ws(':', 'recordatorio', p_orden_id, x.usuario_id, extract(epoch from v_coord.horario)),
        pg_catalog.jsonb_build_object('rol', x.rol, 'horario', v_coord.horario,
          'modalidad', v_coord.modalidad, 'paga', v_coord.paga_envio),
        v_coord.horario, p_ahora)
      from (values (v_orden.comprador_id, 'comprador'), (v_orden.vendedor_id, 'vendedor')) x(usuario_id, rol);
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
      perform moderacion.avisar(p_orden_id, x.usuario_id, 'sin_envio',
          pg_catalog.concat_ws(':', 'sin_envio', p_orden_id, x.usuario_id, extract(epoch from v_coord.horario)),
          pg_catalog.jsonb_build_object('rol', x.rol), p_ahora + interval '12 hours', p_ahora)
        from (values (v_orden.comprador_id, 'comprador'), (v_orden.vendedor_id, 'vendedor')) x(usuario_id, rol);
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

-- Lo que se anotó sigue siendo cierto. El vencimiento, el teléfono y la cuenta se miran aparte.
create function moderacion.aviso_vigente(p_aviso moderacion.avisos_telefono) returns boolean
language sql stable set search_path = ''
as $$
  select case p_aviso.tipo
    when 'recordatorio' then moderacion.envio_viable(p_aviso.orden_id)
      and moderacion.horario_acordado(p_aviso.orden_id) = (p_aviso.datos->>'horario')::timestamptz
    when 'costo' then moderacion.envio_viable(p_aviso.orden_id) and exists (
      select 1 from public.envios e where e.id = (p_aviso.datos->>'envio_id')::uuid
         and e.estado = 'por_aprobar' and e.costo = (p_aviso.datos->>'costo')::numeric
         -- Si se corrigió y volvió al mismo valor, sale solo el último.
         and not exists (select 1 from moderacion.avisos_telefono n
                          where n.orden_id = p_aviso.orden_id and n.tipo = 'costo' and n.created_at > p_aviso.created_at))
    when 'costo_aprobado' then moderacion.envio_viable(p_aviso.orden_id) and exists (
      select 1 from public.envios e where e.id = (p_aviso.datos->>'envio_id')::uuid and e.estado = 'aprobado')
    when 'te_llego' then exists (select 1 from public.cobros c where c.orden_id = p_aviso.orden_id and c.estado = 'retenido')
      and not exists (select 1 from public.reclamos r where r.orden_id = p_aviso.orden_id and r.estado = 'abierto')
    when 'reclamo' then exists (
      select 1 from public.reclamos r
       where r.orden_id = p_aviso.orden_id and r.estado = 'abierto' and r.version_en is null)
    when 'horario_cambiado' then exists (
      select 1 from public.coordinacion_entrega c join public.ordenes o on o.id = c.orden_id
       where c.orden_id = p_aviso.orden_id and c.revision = (p_aviso.datos->>'revision')::integer
         and c.horario = (p_aviso.datos->>'horario')::timestamptz
         and o.estado in ('pago_pendiente', 'pago_confirmado')
         and not exists (select 1 from public.entregas e where e.orden_id = o.id)
         and not exists (select 1 from public.reclamos r where r.orden_id = o.id and r.estado = 'abierto'))
    when 'resuelto' then true
    -- sin_envio y horario_liberado: mientras siga sin horario.
    else moderacion.horario_acordado(p_aviso.orden_id) is null
      and exists (select 1 from public.ordenes o where o.id = p_aviso.orden_id and o.estado = 'coordinando')
      and not exists (select 1 from public.entregas e where e.orden_id = p_aviso.orden_id)
      and not exists (select 1 from public.reclamos r where r.orden_id = p_aviso.orden_id and r.estado = 'abierto')
      and (p_aviso.tipo <> 'horario_liberado' or not moderacion.compra_pagada(p_aviso.orden_id))
  end;
$$;

-- Descarta lo que ya no vale y entrega hasta p_limite avisos, cada uno con el token de esta toma.
create function public.tomar_avisos_telefono(p_limite integer default 20)
returns table (id uuid, token uuid, tipo text, datos jsonb, telefono text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_aviso moderacion.avisos_telefono%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_quedan integer := greatest(0, least(coalesce(p_limite, 0), 100));
  v_telefono text;
  v_descarte text;
  v_token uuid;
begin
  for v_aviso in
    select * from moderacion.avisos_telefono a
     where a.estado = 'pendiente' and (a.tomado_en is null or a.tomado_en <= v_ahora - interval '5 minutes')
     order by a.vence_en, a.created_at
     for update skip locked
  loop
    exit when v_quedan = 0;
    select u.phone::text into v_telefono from auth.users u
     where u.id = v_aviso.destinatario_id and u.phone_confirmed_at is not null and coalesce(u.phone, '') <> ''
       and not exists (select 1 from moderacion.cuentas c where c.usuario_id = u.id);
    v_descarte := case
      when v_aviso.vence_en <= v_ahora then 'vencido'
      when not coalesce(moderacion.aviso_vigente(v_aviso), false) then 'no_vigente'
      when v_telefono is null then 'sin_telefono'
    end;
    if v_descarte is not null then
      update moderacion.avisos_telefono a set estado = 'descartado', codigo = v_descarte where a.id = v_aviso.id;
    elsif v_aviso.intentos >= 3 then
      update moderacion.avisos_telefono a set estado = 'fallido', codigo = 'abandonado' where a.id = v_aviso.id;
    else
      v_token := extensions.gen_random_uuid();
      update moderacion.avisos_telefono a set token = v_token, tomado_en = v_ahora, intentos = a.intentos + 1
       where a.id = v_aviso.id;
      v_quedan := v_quedan - 1;
      return query
        select v_aviso.id, v_token, v_aviso.tipo,
               v_aviso.datos || pg_catalog.jsonb_build_object('titulo', p.titulo, 'orden_id', o.id, 'subasta_id', o.subasta_id),
               v_telefono
          from public.ordenes o join public.productos p on p.id = o.producto_id
         where o.id = v_aviso.orden_id;
    end if;
  end loop;
end;
$$;

-- 'sin_intento' como código de un reintento: no se llegó a probar con este aviso y no cuenta.
create function public.cerrar_aviso_telefono(p_id uuid, p_token uuid, p_resultado text, p_codigo text default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_resultado is null or p_resultado not in ('enviado', 'reintentar', 'rechazado') then return false; end if;
  update moderacion.avisos_telefono a
     set estado = case
           when p_resultado = 'enviado' then 'enviado'
           when p_resultado = 'rechazado' then 'fallido'
           when a.intentos >= 3 and p_codigo is distinct from 'sin_intento' then 'fallido'
           else 'pendiente'
         end,
         intentos = a.intentos - case when p_resultado = 'reintentar' and p_codigo = 'sin_intento' then 1 else 0 end,
         enviado_en = case when p_resultado = 'enviado' then clock_timestamp() end,
         codigo = left(p_codigo, 40), token = null, tomado_en = null
   where a.id = p_id and a.token = p_token and a.estado = 'pendiente';
  return found;
end;
$$;

-- Limpia lo viejo y llama a la web solo si hay algo para mandar.
create function moderacion.despachar_avisos_telefono() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secreto text;
begin
  delete from moderacion.avisos_telefono where created_at < now() - interval '30 days';
  if not exists (select 1 from moderacion.avisos_telefono
                  where estado = 'pendiente' and vence_en > clock_timestamp()
                    and (tomado_en is null or tomado_en <= clock_timestamp() - interval '5 minutes')) then
    return;
  end if;
  -- El bloque propio deja hecha la limpieza si falla la llamada.
  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'avisos_telefono_url';
    select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'avisos_telefono_secret';
    if coalesce(v_url, '') = '' or coalesce(v_secreto, '') = '' then return; end if;
    perform net.http_post(
      url := v_url,
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secreto),
      timeout_milliseconds := 10000
    );
  exception when others then
    -- Solo el SQLSTATE: el mensaje podría traer la URL o el secreto.
    raise warning 'despachar_avisos_telefono: SQLSTATE %', sqlstate;
  end;
end;
$$;

revoke all on function
  moderacion.avisar(uuid, uuid, text, text, jsonb, timestamptz, timestamptz), moderacion.avisar_envio(),
  moderacion.avisar_entrega(), moderacion.avisar_reclamo(), moderacion.avisar_resolucion(),
  moderacion.avisar_cambio_horario(), moderacion.aviso_vigente(moderacion.avisos_telefono),
  moderacion.despachar_avisos_telefono()
  from public, anon, authenticated, service_role;
revoke all on function public.tomar_avisos_telefono(integer), public.cerrar_aviso_telefono(uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.tomar_avisos_telefono(integer), public.cerrar_aviso_telefono(uuid, uuid, text, text)
  to service_role;

select cron.schedule('avisos-telefono', '* * * * *', $$select moderacion.despachar_avisos_telefono()$$);
