-- Apelaciones: la persona con la cuenta frenada o cerrada cuenta su versión y Remata responde.
-- Una por decisión. La decisión es el evento de cuenta más nuevo; si hay otro, la apelación queda reemplazada.

alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr', 'verificacion', 'equipo',
    'live', 'live_producto', 'mensaje', 'apelacion'));

create table moderacion.apelaciones (
  id uuid primary key default extensions.gen_random_uuid(),
  decision_id bigint not null unique references moderacion.eventos (id) on delete restrict,
  usuario_id uuid not null references public.usuarios (id) on delete restrict,
  texto text not null check (char_length(texto) between 20 and 1000),
  -- Para avisar que hay respuesta. Opcional: la página lo pide recién cuando Remata pueda mandar correos.
  correo text check (char_length(correo) between 3 and 254),
  fotos text[] not null default '{}' check (cardinality(fotos) <= 3),
  creado_en timestamptz not null default now(),
  resultado text check (resultado in ('habilitada', 'mantenida')),
  respuesta text check (char_length(respuesta) between 1 and 500),
  respondida_por uuid,
  respondida_en timestamptz,
  check ((resultado is null) = (respuesta is null)
    and (resultado is null) = (respondida_por is null)
    and (resultado is null) = (respondida_en is null))
);
create index apelaciones_usuario_idx on moderacion.apelaciones (usuario_id, creado_en desc);
create index apelaciones_sin_responder_idx on moderacion.apelaciones (creado_en) where resultado is null;
create index apelaciones_fotos_idx on moderacion.apelaciones using gin (fotos);
alter table moderacion.apelaciones enable row level security;
revoke all on moderacion.apelaciones from public, anon, authenticated, service_role;

-- La decisión que hoy tiene restringida a la cuenta; null si está habilitada.
create function moderacion.decision_vigente(p_usuario_id uuid) returns bigint
language sql stable set search_path = '' as $$
  select e.id from (
    select id, accion from moderacion.eventos
     where objetivo_id = p_usuario_id and objetivo_tipo = 'cuenta' order by id desc limit 1) e
   where e.accion in ('en_revision', 'baneada')
     and exists (select 1 from moderacion.cuentas where usuario_id = p_usuario_id);
$$;

create function moderacion.estado_apelacion(a moderacion.apelaciones) returns text
language sql stable set search_path = '' as $$
  select case when a.resultado is not null then a.resultado
              when a.decision_id = moderacion.decision_vigente(a.usuario_id) then 'pendiente'
              else 'reemplazada' end;
$$;

-- Fotos: privadas, sin políticas de UPDATE ni DELETE.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('apelaciones', 'apelaciones', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function moderacion.puede_ver_foto_apelacion(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from moderacion.apelaciones a
                  where a.fotos @> array[p_path]
                    and (a.usuario_id = (select auth.uid()) or (select moderacion.tiene_nivel('moderador'))));
$$;

create policy apelaciones_subir on storage.objects for insert to authenticated with check (
  bucket_id = 'apelaciones'
  and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'));
create policy apelaciones_leer on storage.objects for select to authenticated
  using (bucket_id = 'apelaciones' and moderacion.puede_ver_foto_apelacion(name));

-- Al revés que los demás: acá sube justamente quien tiene la cuenta restringida y todavía puede apelar.
create function moderacion.validar_foto_apelacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := split_part(new.name, '/', 1);
  v_decision bigint;
begin
  -- Carpeta ajena: la rechaza la política; un error distinto acá delataría cómo está la otra cuenta.
  if current_setting('role', true) in ('anon', 'authenticated')
     and v_usuario is distinct from (select auth.uid())::text then
    return new;
  end if;
  select moderacion.decision_vigente(u.id) into v_decision from public.usuarios u where u.id::text = v_usuario;
  if v_decision is null or exists (select 1 from moderacion.apelaciones where decision_id = v_decision) then
    raise exception 'No podés subir esta foto.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.fotos.apelacion:' || v_usuario, 0));
  if (select count(*) from storage.objects
       where bucket_id = new.bucket_id and name like v_usuario || '/%' and name <> new.name
         and created_at > clock_timestamp() - interval '24 hours') >= 20 then
    raise exception 'Llegaste al límite de fotos por hoy.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger validar_foto_apelacion before insert on storage.objects
for each row when (new.bucket_id = 'apelaciones')
execute function moderacion.validar_foto_apelacion();

-- La persona. Sin comprobar la restricción a propósito: es la única puerta que le queda.
create function public.mi_apelacion() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
  v_decision bigint;
  v_e record;
  v_a moderacion.apelaciones%rowtype;
  v_hay boolean;
begin
  if v_yo is null then return moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.'); end if;
  v_decision := moderacion.decision_vigente(v_yo);
  if v_decision is not null then
    select * into v_a from moderacion.apelaciones where decision_id = v_decision;
    v_hay := found;
  else
    -- Habilitada: solo interesa si fue por la apelación y no pasó nada más con la cuenta.
    select a.* into v_a from moderacion.apelaciones a
     where a.usuario_id = v_yo and a.resultado = 'habilitada'
       and a.decision_id = (select e.id from moderacion.eventos e
                             where e.objetivo_id = v_yo and e.objetivo_tipo = 'cuenta' order by e.id desc offset 1 limit 1);
    v_hay := found;
  end if;
  select accion, motivo into v_e from moderacion.eventos where id = v_decision;
  return jsonb_build_object('ok', true,
    -- Juntos: se apela la decisión que se leyó.
    'decision_id', v_decision, 'accion', v_e.accion, 'motivo', v_e.motivo,
    'puede_apelar', v_decision is not null and not v_hay,
    'correo', (select email from public.usuarios where id = v_yo),
    'apelacion', case when v_hay then jsonb_build_object(
      'estado', moderacion.estado_apelacion(v_a), 'texto', v_a.texto, 'correo', v_a.correo, 'fotos', to_jsonb(v_a.fotos),
      'creado_en', v_a.creado_en, 'respuesta', v_a.respuesta, 'respondida_en', v_a.respondida_en) end);
end;
$$;

-- p_decision_id es la que la persona leyó: si mientras escribía hubo otra, tiene que verla antes de gastar su apelación.
create function public.enviar_apelacion(p_decision_id bigint, p_texto text, p_correo text default null, p_fotos text[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
  v_decision bigint;
  v_texto text := moderacion.limpiar_texto(p_texto);
  v_correo text := nullif(lower(moderacion.limpiar_texto(p_correo)), '');
  v_fotos text[] := coalesce(p_fotos, '{}');
begin
  if v_yo is null then return moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  v_decision := moderacion.decision_vigente(v_yo);
  if v_decision is null then
    return moderacion.error_live('CUENTA_HABILITADA', 'Tu cuenta no tiene una decisión para apelar.');
  end if;
  if v_decision is distinct from p_decision_id then
    return moderacion.error_live('DECISION_CAMBIO', 'Hubo otra decisión sobre tu cuenta. Leela antes de apelar.');
  end if;
  if exists (select 1 from moderacion.apelaciones where decision_id = v_decision) then
    return moderacion.error_live('YA_APELADA', 'Ya apelaste esta decisión.');
  end if;
  if char_length(v_texto) not between 20 and 1000 then
    return moderacion.error_live('TEXTO_INVALIDO', 'Escribí entre 20 y 1.000 letras.');
  end if;
  if char_length(v_correo) > 254 or v_correo !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    return moderacion.error_live('CORREO_INVALIDO', 'Revisá el correo: le falta algo.');
  end if;
  -- Solo fotos de las últimas 12 horas: la limpieza pudo haber listado ya una de 24 y la borraría.
  -- "is distinct from true": un null adentro del arreglo tampoco pasa.
  if cardinality(v_fotos) > 3
     or (select count(distinct f) from unnest(v_fotos) f) <> cardinality(v_fotos)
     or exists (select 1 from unnest(v_fotos) f
                 where (f ~ ('^' || v_yo::text || '/[0-9a-f-]{36}\.jpg$')) is distinct from true
                    or not exists (select 1 from storage.objects o where o.bucket_id = 'apelaciones' and o.name = f
                                     and o.created_at > now() - interval '12 hours')
                    or exists (select 1 from moderacion.apelaciones a where a.fotos @> array[f])) then
    return moderacion.error_live('FOTOS_INVALIDAS', 'No pudimos usar las fotos. Volvé a elegirlas.');
  end if;
  insert into moderacion.apelaciones (decision_id, usuario_id, texto, correo, fotos)
  values (v_decision, v_yo, v_texto, v_correo, v_fotos);
  return jsonb_build_object('ok', true);
end;
$$;

-- El panel. Pendientes: primero la que más espera. Respondidas: las últimas 100, con las reemplazadas.
create function public.apelaciones_admin(p_respondidas boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'apelaciones', coalesce((
    select jsonb_agg(to_jsonb(t) - 'orden' order by t.orden, t.id)
      from (
        select x.id, x.nombre, x.usuario, x.decision, x.estado, x.creado_en, x.respondida_en,
               case when p_respondidas then -extract(epoch from coalesce(x.respondida_en, x.creado_en))
                    else extract(epoch from x.creado_en) end as orden
          from (select a.id, u.nombre_completo as nombre, u.nombre_usuario as usuario, e.accion as decision,
                       moderacion.estado_apelacion(a) as estado, a.creado_en, a.respondida_en
                  from moderacion.apelaciones a
                  join public.usuarios u on u.id = a.usuario_id
                  join moderacion.eventos e on e.id = a.decision_id
                 where coalesce(p_respondidas, false) or a.resultado is null) x
         where (x.estado <> 'pendiente') = coalesce(p_respondidas, false)
         order by orden, x.id limit 100) t
  ), '[]'::jsonb));
end;
$$;

create function public.apelacion_admin(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_a moderacion.apelaciones%rowtype;
  v_u public.usuarios%rowtype;
  v_e moderacion.eventos%rowtype;
  v_estado text;
  v_ajena boolean;
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  select * into v_a from moderacion.apelaciones where id = p_id;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Apelación no encontrada.'); end if;
  select * into v_u from public.usuarios where id = v_a.usuario_id;
  select * into v_e from moderacion.eventos where id = v_a.decision_id;
  v_estado := moderacion.estado_apelacion(v_a);
  v_ajena := v_a.usuario_id <> (select auth.uid()) and not moderacion.es_del_equipo(v_a.usuario_id);
  return jsonb_build_object('ok', true, 'apelacion', jsonb_build_object(
    'id', v_a.id, 'usuario_id', v_u.id, 'nombre', v_u.nombre_completo, 'usuario', v_u.nombre_usuario,
    'cuenta', coalesce((select estado from moderacion.cuentas where usuario_id = v_u.id), 'habilitada'),
    'decision', jsonb_build_object('accion', v_e.accion, 'motivo', v_e.motivo, 'creado_en', v_e.creado_en,
      'por', (select nombre_completo from public.usuarios where id = v_e.actor_id),
      'es_propia', v_e.actor_id = (select auth.uid())),
    'texto', v_a.texto, 'fotos', to_jsonb(v_a.fotos), 'creado_en', v_a.creado_en,
    'ventas', (select count(*) from public.ordenes where vendedor_id = v_u.id and estado in ('entregado', 'completada')),
    'reclamos', (select count(*) from public.reclamos r join public.ordenes o on o.id = r.orden_id
                  where o.vendedor_id = v_u.id and r.estado = 'abierto'),
    'verificada', exists (select 1 from moderacion.verificaciones where usuario_id = v_u.id and estado = 'verificada'),
    'anteriores', (select jsonb_build_object('revisiones', count(*) filter (where accion = 'en_revision'),
                      'cierres', count(*) filter (where accion = 'baneada'))
                     from moderacion.eventos where objetivo_id = v_u.id and objetivo_tipo = 'cuenta' and id < v_e.id),
    'estado', v_estado, 'respuesta', v_a.respuesta, 'respondida_en', v_a.respondida_en,
    'respondida_por', (select nombre_completo from public.usuarios where id = v_a.respondida_por),
    'es_mi_respuesta', coalesce(v_a.respondida_por = (select auth.uid()), false),
    -- Las mismas reglas que aplica responder_apelacion.
    'puede_responder', v_estado = 'pendiente' and v_ajena
      and (v_e.accion = 'en_revision' or moderacion.tiene_nivel('dueno')),
    'solo_dueno', v_estado = 'pendiente' and v_e.accion = 'baneada' and not moderacion.tiene_nivel('dueno')));
end;
$$;

create function public.responder_apelacion(p_id uuid, p_habilitar boolean, p_respuesta text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_a moderacion.apelaciones%rowtype;
  v_yo uuid := (select auth.uid());
  v_respuesta text := moderacion.limpiar_texto(p_respuesta);
  v_resultado text := case when p_habilitar then 'habilitada' else 'mantenida' end;
begin
  -- El mismo candado que moderar_cuenta: la decisión no cambia mientras se responde.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés hacer esto.');
  end if;
  if p_habilitar is null or char_length(v_respuesta) not between 1 and 500 then
    return moderacion.error_live('RESPUESTA_INVALIDA', 'Escribí una respuesta de hasta 500 caracteres.');
  end if;
  select * into v_a from moderacion.apelaciones where id = p_id for update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Apelación no encontrada.'); end if;
  if v_a.resultado is not null then
    -- El mismo envío repetido (doble toque o respuesta perdida) no es un error.
    if v_a.respondida_por = v_yo and v_a.resultado = v_resultado and v_a.respuesta = v_respuesta then
      return jsonb_build_object('ok', true);
    end if;
    return moderacion.error_live('YA_RESPONDIDA', 'Esta apelación ya tiene respuesta.');
  end if;
  if moderacion.estado_apelacion(v_a) <> 'pendiente' then
    return moderacion.error_live('REEMPLAZADA', 'Hubo otra decisión sobre esta cuenta.');
  end if;
  if v_a.usuario_id = v_yo then return moderacion.error_live('ES_PROPIA', 'No podés responder tu propia apelación.'); end if;
  if moderacion.es_del_equipo(v_a.usuario_id) then
    return moderacion.error_live('ES_DEL_EQUIPO', 'Es de alguien del equipo: primero hay que sacarlo.');
  end if;
  if not moderacion.tiene_nivel('dueno')
     and exists (select 1 from moderacion.cuentas where usuario_id = v_a.usuario_id and estado = 'baneada') then
    return moderacion.error_live('SOLO_DUENO', 'Solo el Dueño puede responder por una cuenta cerrada.');
  end if;
  if p_habilitar then
    -- Con sus reglas y su evento; si no lo hace, no se guarda ninguna respuesta.
    if not public.moderar_cuenta(v_a.usuario_id, 'reactivar', v_respuesta) then
      return moderacion.error_live('NO_AUTORIZADO', 'No se pudo habilitar la cuenta.');
    end if;
  else
    -- Tipo aparte: no es una decisión nueva, así que no abre otra apelación ni tapa el motivo.
    perform moderacion.registrar_evento(v_a.usuario_id, 'apelacion', 'apelacion_mantenida', v_respuesta);
  end if;
  update moderacion.apelaciones set resultado = v_resultado, respuesta = v_respuesta,
         respondida_por = v_yo, respondida_en = now() where id = v_a.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Lo que ya existía, más las apelaciones.
create or replace function moderacion.historial_visible(p_tipo text) returns boolean
language sql stable set search_path = '' as $$
  select moderacion.tiene_nivel('pagos') or (moderacion.tiene_nivel('moderador')
    and p_tipo in ('cuenta', 'publicacion', 'subasta', 'equipo', 'live', 'live_producto', 'mensaje', 'apelacion'));
$$;

create or replace function public.historial_admin(p_persona uuid default null, p_accion text default null,
  p_desde timestamptz default null, p_hasta timestamptz default null, p_antes_de bigint default null)
returns table(id bigint, actor_id uuid, objetivo_id uuid, objetivo_tipo text, accion text, motivo text,
  creado_en timestamptz, actor_nombre text, sobre text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.actor_id, e.objetivo_id, e.objetivo_tipo, e.accion, e.motivo, e.creado_en,
         (select u.nombre_completo from public.usuarios u where u.id = e.actor_id),
         case e.objetivo_tipo
           when 'cuenta' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'equipo' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'apelacion' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'subasta' then (select p.titulo from public.subastas s join public.productos p on p.id = s.producto_id
                                 where s.id = e.objetivo_id)
           when 'publicacion' then (select p.titulo from public.productos p where p.id = e.objetivo_id)
           when 'live' then (select l.titulo from public.lives l where l.id = e.objetivo_id)
           when 'mensaje' then (select l.titulo from public.live_mensajes m join public.lives l on l.id = m.live_id
                                 where m.id = e.objetivo_id)
           when 'live_producto' then (select p.titulo from public.live_productos lp
                                        join public.productos p on p.id = lp.producto_id where lp.id = e.objetivo_id)
           when 'orden' then (select p.titulo from public.ordenes o join public.productos p on p.id = o.producto_id
                               where o.id = e.objetivo_id)
           when 'pago' then (select p.titulo from public.pagos g join public.productos p on p.id = g.producto_id
                              where g.id = e.objetivo_id)
           when 'qr' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = coalesce(
                             (select q.vendedor_id from public.qr_vendedor q where q.id = e.objetivo_id), e.objetivo_id))
           when 'verificacion' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = coalesce(
                             (select v.usuario_id from moderacion.verificaciones v where v.id = e.objetivo_id), e.objetivo_id))
         end
    from moderacion.eventos e
   where moderacion.historial_visible(e.objetivo_tipo)
     and (p_persona is null or e.actor_id = p_persona)
     and (p_accion is null or e.accion = p_accion)
     and (p_desde is null or e.creado_en >= p_desde)
     and (p_hasta is null or e.creado_en < p_hasta)
     and (p_antes_de is null or e.id < p_antes_de)
   order by e.id desc limit 100;
$$;

create or replace function public.pendientes_admin() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_moderador boolean := moderacion.tiene_nivel('moderador');
  v_pagos boolean := moderacion.tiene_nivel('pagos');
  v_r jsonb := jsonb_build_object('ok', true);
begin
  if not (v_moderador or v_pagos) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  if v_pagos then
    v_r := v_r || jsonb_build_object(
      'casos', (select jsonb_build_object('total', count(*),
                  'reclamos', count(*) filter (where c->>'tipo' = 'reclamo'),
                  'devoluciones', count(*) filter (where c->>'tipo' = 'devolucion'),
                  'otros', count(*) filter (where c->>'tipo' not in ('reclamo', 'devolucion')))
                  from jsonb_array_elements(public.casos_remata()->'casos') c),
      'qr', (select jsonb_build_object('total', count(*), 'desde', min(q.enviado_en))
               from public.qr_vendedor q join public.usuarios u on u.id = q.vendedor_id
              where q.estado = 'en_revision'),
      'identidades', (select jsonb_build_object('total', count(*), 'desde', min(v.enviado_en))
                        from moderacion.verificaciones v join public.usuarios u on u.id = v.usuario_id
                       where v.estado = 'en_revision'));
  end if;
  if v_moderador then
    v_r := v_r || jsonb_build_object(
      'cuentas_en_revision', (select count(*) from moderacion.cuentas c join public.usuarios u on u.id = c.usuario_id
                               where c.estado = 'en_revision'),
      'apelaciones', (select jsonb_build_object('total', count(*), 'desde', min(a.creado_en))
                        from moderacion.apelaciones a
                       where a.resultado is null and moderacion.estado_apelacion(a) = 'pendiente'),
      'cierres_fallidos', (select count(*) from moderacion.cierres_fallidos c
                             join public.subastas s on s.id = c.subasta_id
                             join public.productos p on p.id = s.producto_id));
  end if;
  return v_r;
end;
$$;

create or replace function public.cuenta_admin(p_usuario_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_usuario public.usuarios%rowtype;
  v_estado text;
  v_equipo boolean;
  v_propia boolean := p_usuario_id = (select auth.uid());
  v_ajena boolean;
  v_motivo record;
begin
  if not (moderacion.tiene_nivel('moderador') or moderacion.tiene_nivel('pagos')) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  select * into v_usuario from public.usuarios where id = p_usuario_id;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Cuenta no encontrada.'); end if;
  v_estado := coalesce((select estado from moderacion.cuentas where usuario_id = p_usuario_id), 'habilitada');
  v_equipo := moderacion.es_del_equipo(p_usuario_id);
  v_ajena := not v_propia and not v_equipo;
  select e.motivo, e.creado_en, u.nombre_completo as por into v_motivo
    from moderacion.eventos e left join public.usuarios u on u.id = e.actor_id
   where v_estado <> 'habilitada' and e.objetivo_id = p_usuario_id and e.objetivo_tipo = 'cuenta'
   order by e.id desc limit 1;

  return jsonb_build_object('ok', true,
    'cuenta', jsonb_build_object(
      'id', v_usuario.id, 'nombre', v_usuario.nombre_completo, 'usuario', v_usuario.nombre_usuario,
      'celular', '+591 ' || left(v_usuario.telefono, 1) || '•• ••• ' || right(v_usuario.telefono, 2),
      'verificada', exists (select 1 from moderacion.verificaciones where usuario_id = p_usuario_id and estado = 'verificada'),
      'ventas', (select count(*) from public.ordenes where vendedor_id = p_usuario_id and estado <> 'cancelada'),
      'publicaciones_activas', (select count(*) from public.subastas s
                                 where s.vendedor_id = p_usuario_id and s.estado = 'activa' and s.finaliza_en > now()
                                   and moderacion.sin_pausa(null, s.id)),
      'publicaciones_total', (select count(*) from public.subastas where vendedor_id = p_usuario_id),
      'estado', v_estado, 'motivo', v_motivo.motivo, 'motivo_por', v_motivo.por, 'motivo_en', v_motivo.creado_en,
      'es_propia', v_propia, 'es_del_equipo', v_equipo,
      'niveles', coalesce((select to_jsonb(niveles) from moderacion.administradores where usuario_id = p_usuario_id), '[]'::jsonb),
      -- Las mismas reglas que aplica moderar_cuenta.
      'puede_revisar', v_ajena and v_estado = 'habilitada' and moderacion.tiene_nivel('moderador'),
      'puede_banear', v_ajena and v_estado <> 'baneada' and moderacion.tiene_nivel('dueno'),
      'puede_reactivar', v_ajena and ((v_estado = 'en_revision' and moderacion.tiene_nivel('moderador'))
        or (v_estado = 'baneada' and moderacion.tiene_nivel('dueno')))),
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'accion', h.accion, 'motivo', h.motivo,
               'actor_nombre', h.nombre_completo, 'creado_en', h.creado_en) order by h.id desc)
        from (select e.id, e.accion, e.motivo, u.nombre_completo, e.creado_en
                from moderacion.eventos e left join public.usuarios u on u.id = e.actor_id
               where e.objetivo_id = p_usuario_id and e.objetivo_tipo in ('cuenta', 'equipo', 'apelacion')
               order by e.id desc limit 50) h
    ), '[]'::jsonb));
end;
$$;

-- Fotos de más de 24 h que ninguna apelación usa (se cerró la página antes de enviar).
create function public.apelaciones_huerfanas(p_limite integer default 100) returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
   where o.bucket_id = 'apelaciones' and o.created_at < now() - interval '24 hours'
     and not exists (select 1 from moderacion.apelaciones a where a.fotos @> array[o.name])
   order by o.created_at
   limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;

create or replace function moderacion.avisar_limpieza_pagos() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secreto text;
begin
  if not exists (select 1 from public.fotos_qr_para_borrar(1))
    and not exists (select 1 from public.evidencia_huerfana(1))
    and not exists (select 1 from public.verificaciones_para_borrar(1))
    and not exists (select 1 from public.apelaciones_huerfanas(1)) then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'pagos_limpieza_url';
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'pagos_limpieza_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secreto, '') = '' then return; end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secreto),
    timeout_milliseconds := 10000
  );
exception when others then
  -- Solo el SQLSTATE: el mensaje podría traer la URL o el secreto.
  raise warning 'avisar_limpieza_pagos: SQLSTATE %', sqlstate;
end;
$$;

revoke all on function moderacion.decision_vigente(uuid), moderacion.estado_apelacion(moderacion.apelaciones),
  moderacion.puede_ver_foto_apelacion(text), moderacion.validar_foto_apelacion()
  from public, anon, authenticated, service_role;
-- La política de lectura la evalúa como authenticated; sin uso del esquema no se puede llamar suelta.
grant execute on function moderacion.puede_ver_foto_apelacion(text) to authenticated;
revoke all on function public.mi_apelacion(), public.enviar_apelacion(bigint, text, text, text[]),
  public.apelaciones_admin(boolean), public.apelacion_admin(uuid), public.responder_apelacion(uuid, boolean, text),
  public.apelaciones_huerfanas(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.mi_apelacion(), public.enviar_apelacion(bigint, text, text, text[]),
  public.apelaciones_admin(boolean), public.apelacion_admin(uuid), public.responder_apelacion(uuid, boolean, text)
  to authenticated;
grant execute on function public.apelaciones_huerfanas(integer) to service_role;
