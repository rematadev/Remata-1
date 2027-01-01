-- Denuncias: cualquiera con cuenta avisa de una subasta, un live, un mensaje o una cuenta, y Remata decide.
-- Nada se oculta solo. Las pendientes de una misma cosa se juntan; quien está denunciado no se entera ni las ve.

alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr', 'verificacion', 'equipo',
    'live', 'live_producto', 'mensaje', 'apelacion', 'denuncia'));

create table moderacion.denuncias_resueltas (
  id uuid primary key default extensions.gen_random_uuid(),
  tipo text not null check (tipo in ('subasta', 'live', 'mensaje', 'cuenta')),
  objetivo_id uuid not null,
  denunciado_id uuid not null references public.usuarios (id) on delete restrict,
  -- La acción del historial que la cerró, o 'descartada'.
  accion text not null check (char_length(accion) between 1 and 64),
  -- El motivo que leyó la persona o la nota interna al descartar.
  texto text check (char_length(texto) between 1 and 500),
  resuelta_por uuid not null,
  resuelta_en timestamptz not null default now()
);
create index denuncias_resueltas_recientes_idx on moderacion.denuncias_resueltas (resuelta_en desc, id);

create table moderacion.denuncias (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('subasta', 'live', 'mensaje', 'cuenta')),
  -- Sin clave foránea: si borran el live o el mensaje, la denuncia y su copia quedan.
  objetivo_id uuid not null,
  denunciado_id uuid not null references public.usuarios (id) on delete restrict,
  denunciante_id uuid not null references public.usuarios (id) on delete restrict,
  motivo text not null,
  detalle text check (char_length(detalle) between 1 and 500),
  -- Título de la subasta o del live, texto del mensaje, nombre de la cuenta: como estaba al denunciar.
  copia text not null,
  creado_en timestamptz not null default now(),
  resolucion_id uuid references moderacion.denuncias_resueltas (id) on delete restrict,
  unique (tipo, objetivo_id, denunciante_id),
  check (denunciante_id <> denunciado_id),
  check (motivo <> 'otro' or detalle is not null)
);
create index denuncias_pendientes_idx on moderacion.denuncias (tipo, objetivo_id) where resolucion_id is null;
create index denuncias_resolucion_idx on moderacion.denuncias (resolucion_id) where resolucion_id is not null;
create index denuncias_denunciante_idx on moderacion.denuncias (denunciante_id, creado_en desc);

alter table moderacion.denuncias enable row level security;
alter table moderacion.denuncias_resueltas enable row level security;
revoke all on moderacion.denuncias, moderacion.denuncias_resueltas from public, anon, authenticated, service_role;

-- La persona.

create function moderacion.motivos_denuncia(p_tipo text) returns text[]
language sql immutable set search_path = '' as $$
  select case p_tipo
    when 'subasta' then array['prohibido', 'falso', 'pago_fuera', 'ofensivo', 'otro']
    when 'live' then array['prohibido', 'falso', 'pago_fuera', 'ofensivo', 'otro']
    when 'mensaje' then array['insultos', 'pago_fuera', 'datos_ajenos', 'repetido', 'otro']
    when 'cuenta' then array['suplanta', 'estafa', 'ofensivo', 'otro']
  end;
$$;

-- Para que la página muestre "Ya denunciaste" antes de escribir. No dice qué se decidió.
create function public.mi_denuncia(p_tipo text, p_objetivo_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when (select auth.uid()) is null
    then moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.')
    else jsonb_build_object('ok', true, 'denuncia', (
      select jsonb_build_object('creado_en', d.creado_en, 'revisada', d.resolucion_id is not null)
        from moderacion.denuncias d
       where d.tipo = p_tipo and d.objetivo_id = p_objetivo_id and d.denunciante_id = (select auth.uid()))) end;
$$;

create function public.denunciar(p_tipo text, p_objetivo_id uuid, p_motivo text, p_detalle text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
  v_detalle text := nullif(moderacion.limpiar_texto(p_detalle), '');
  v_ya moderacion.denuncias%rowtype;
  v_denunciado uuid;
  v_copia text;
begin
  if exists (select 1 from moderacion.cuentas where usuario_id = v_yo and estado <> 'habilitada') then
    return moderacion.error_live('CUENTA_RESTRINGIDA', 'Tu cuenta no puede denunciar mientras no esté habilitada.');
  end if;
  if v_yo is null or not public.mi_cuenta_remata_habilitada()
     or not exists (select 1 from public.usuarios where id = v_yo) then
    return moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.');
  end if;
  if p_objetivo_id is null or moderacion.motivos_denuncia(p_tipo) is null
     or p_motivo is null or p_motivo <> all (moderacion.motivos_denuncia(p_tipo)) then
    return moderacion.error_live('MOTIVO_INVALIDO', 'Elegí un motivo.');
  end if;
  if char_length(v_detalle) > 500 then
    return moderacion.error_live('DETALLE_INVALIDO', 'Escribí hasta 500 letras.');
  end if;
  if p_motivo = 'otro' and v_detalle is null then
    return moderacion.error_live('DETALLE_INVALIDO', 'Contanos qué pasó.');
  end if;

  -- De a una por persona (límite diario) y de a una por cosa (descartar usa el orden de los id).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.denuncias.de.' || v_yo, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.denuncias.' || p_tipo || p_objetivo_id, 0));
  select * into v_ya from moderacion.denuncias
   where tipo = p_tipo and objetivo_id = p_objetivo_id and denunciante_id = v_yo;
  if found then
    -- El mismo envío repetido (doble toque o respuesta perdida) no es un error.
    if v_ya.motivo = p_motivo and v_ya.detalle is not distinct from v_detalle then
      return jsonb_build_object('ok', true);
    end if;
    return moderacion.error_live('YA_DENUNCIADA', 'Ya la denunciaste.');
  end if;

  case p_tipo
    when 'subasta' then
      select s.vendedor_id, p.titulo into v_denunciado, v_copia
        from public.subastas s join public.productos p on p.id = s.producto_id
       where s.id = p_objetivo_id and p.estado <> 'borrador'
         and not exists (select 1 from moderacion.retiros r where r.subasta_id = s.id);
    when 'live' then
      select l.vendedor_id, l.titulo into v_denunciado, v_copia from public.lives l
       where l.id = p_objetivo_id and l.estado <> 'preparando';
    when 'mensaje' then
      select m.usuario_id, m.texto into v_denunciado, v_copia from public.live_mensajes m
       where m.id = p_objetivo_id
         and not exists (select 1 from moderacion.eventos e where e.objetivo_id = m.id and e.accion = 'mensaje_ocultado');
    else
      select u.id, u.nombre_completo into v_denunciado, v_copia from public.usuarios u where u.id = p_objetivo_id;
  end case;
  if v_denunciado is null then return moderacion.error_live('NO_ENCONTRADA', 'Ya no está disponible.'); end if;
  if v_denunciado = v_yo then return moderacion.error_live('ES_PROPIA', 'No podés denunciar lo tuyo.'); end if;
  if (select count(*) from moderacion.denuncias
       where denunciante_id = v_yo and creado_en > now() - interval '24 hours') >= 20 then
    return moderacion.error_live('LIMITE', 'Ya mandaste muchas denuncias hoy. Probá mañana.');
  end if;
  insert into moderacion.denuncias (tipo, objetivo_id, denunciado_id, denunciante_id, motivo, detalle, copia)
  values (p_tipo, p_objetivo_id, v_denunciado, v_yo, p_motivo, v_detalle, v_copia);
  return jsonb_build_object('ok', true);
end;
$$;

-- El equipo.

-- Cierra las pendientes de una cosa. p_hasta: solo las que vio quien decidió.
create function moderacion.cerrar_denuncias(p_tipo text, p_objetivo_id uuid, p_accion text, p_texto text,
  p_actor uuid, p_hasta bigint default null) returns void
language plpgsql set search_path = '' as $$
declare
  v_ids bigint[];
  v_denunciado uuid;
  v_id uuid;
begin
  select array_agg(t.id), (array_agg(t.denunciado_id))[1] into v_ids, v_denunciado
    from (select id, denunciado_id from moderacion.denuncias
           where tipo = p_tipo and objetivo_id = p_objetivo_id and resolucion_id is null
             and (p_hasta is null or id <= p_hasta)
           order by id for update) t;
  if v_ids is null then return; end if;
  insert into moderacion.denuncias_resueltas (tipo, objetivo_id, denunciado_id, accion, texto, resuelta_por)
  values (p_tipo, p_objetivo_id, v_denunciado, p_accion, p_texto, p_actor) returning id into v_id;
  update moderacion.denuncias set resolucion_id = v_id where id = any (v_ids);
end;
$$;

-- Una medida tomada desde cualquier parte del panel cierra las denuncias de esa misma cosa.
create function moderacion.denuncias_por_evento() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.cerrar_denuncias(new.objetivo_tipo, new.objetivo_id, new.accion, btrim(new.motivo), new.actor_id);
  return null;
end;
$$;
create trigger denuncias_por_evento after insert on moderacion.eventos
  for each row when ((new.objetivo_tipo, new.accion) in (('subasta', 'subasta_ocultada'), ('subasta', 'subasta_cancelada'),
    ('live', 'live_cortado'), ('mensaje', 'mensaje_ocultado'), ('cuenta', 'en_revision'), ('cuenta', 'baneada')))
  execute function moderacion.denuncias_por_evento();

-- Cómo está hoy lo denunciado. Sin fila si ya no existe.
create function moderacion.estado_denunciado(p_tipo text, p_objetivo_id uuid) returns text
language sql stable set search_path = '' as $$
  select case p_tipo
    when 'subasta' then (select e.estado from public.subastas s cross join lateral moderacion.situacion_subasta(s.id) e
                          where s.id = p_objetivo_id)
    when 'live' then (select l.estado::text from public.lives l where l.id = p_objetivo_id)
    when 'mensaje' then (select case when m.oculto_en is null then 'visible' else 'oculto' end
                           from public.live_mensajes m where m.id = p_objetivo_id)
    when 'cuenta' then coalesce((select c.estado::text from moderacion.cuentas c where c.usuario_id = p_objetivo_id), 'habilitada')
  end;
$$;

-- Las mismas reglas que aplican las funciones de cada medida.
create function moderacion.medidas_denuncia(p_tipo text, p_objetivo_id uuid, p_denunciado uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  v_medidas text[] := '{}';
  v_cuenta text := moderacion.estado_denunciado('cuenta', p_denunciado);
  v_sit record;
begin
  if moderacion.bloqueo_sobre(p_denunciado) is null then
    if p_tipo = 'subasta' then
      v_sit := moderacion.situacion_subasta(p_objetivo_id);
      if v_sit.puede_ocultar then v_medidas := v_medidas || 'ocultar'::text; end if;
      if v_sit.puede_cancelar then v_medidas := v_medidas || 'cancelar'::text; end if;
    elsif p_tipo = 'live' and exists (select 1 from public.lives where id = p_objetivo_id and estado <> 'finalizado') then
      v_medidas := array['cortar', 'sacar_producto'];
    elsif p_tipo = 'mensaje' and exists (
        select 1 from public.live_mensajes m join public.lives l on l.id = m.live_id
         where m.id = p_objetivo_id and moderacion.bloqueo_sobre(l.vendedor_id) is null
           and not exists (select 1 from moderacion.eventos e where e.objetivo_id = m.id and e.accion = 'mensaje_ocultado')) then
      v_medidas := array['ocultar'];
    end if;
  end if;
  if p_denunciado <> (select auth.uid()) and not moderacion.es_del_equipo(p_denunciado) then
    if v_cuenta = 'habilitada' then v_medidas := v_medidas || 'revisar_cuenta'::text; end if;
    if p_tipo = 'cuenta' and v_cuenta <> 'baneada' and moderacion.tiene_nivel('dueno') then
      v_medidas := v_medidas || 'cerrar_cuenta'::text;
    end if;
  end if;
  return v_medidas;
end;
$$;

-- Nadie del equipo ve las denuncias en su contra: sabría quién lo denunció.
create function public.denuncias_admin(p_resueltas boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'denuncias', coalesce((
    select jsonb_agg(to_jsonb(t) - 'orden' - 'en_vivo' order by t.en_vivo desc, t.orden, t.desde, t.objetivo_id)
      from (
        select g.tipo, g.objetivo_id, g.resolucion_id, g.copia as titulo, g.personas, g.desde,
               u.nombre_completo as denunciado, r.accion, r.resuelta_en,
               moderacion.estado_denunciado(g.tipo, g.objetivo_id) as estado,
               case when g.tipo = 'subasta' then (select p.fotos -> 0 from public.subastas s
                  join public.productos p on p.id = s.producto_id where s.id = g.objetivo_id) end as foto,
               r.id is null and g.tipo = 'live'
                 and exists (select 1 from public.lives l where l.id = g.objetivo_id and l.estado = 'en_vivo') as en_vivo,
               case when r.id is null then -g.personas else -extract(epoch from r.resuelta_en) end as orden
          from (select d.tipo, d.objetivo_id, d.resolucion_id, d.denunciado_id, count(*) as personas, min(d.creado_en) as desde,
                       (array_agg(d.copia order by d.id desc))[1] as copia
                  from moderacion.denuncias d
                 where (d.resolucion_id is not null) = coalesce(p_resueltas, false)
                   and d.denunciado_id <> (select auth.uid())
                 group by d.tipo, d.objetivo_id, d.resolucion_id, d.denunciado_id) g
          join public.usuarios u on u.id = g.denunciado_id
          left join moderacion.denuncias_resueltas r on r.id = g.resolucion_id
         order by en_vivo desc, orden, g.desde, g.objetivo_id
         limit 100) t
  ), '[]'::jsonb));
end;
$$;

-- Sin p_resolucion_id, las pendientes de esa cosa; con él, las que cerró esa decisión.
create function public.denuncia_admin(p_tipo text, p_objetivo_id uuid, p_resolucion_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_g record;
  v_u public.usuarios%rowtype;
  v_r moderacion.denuncias_resueltas%rowtype;
  v_medidas text[] := '{}';
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  select count(*) as personas, max(d.id) as hasta, count(*) filter (where d.detalle is null) as sin_detalle,
         (array_agg(d.copia order by d.id desc))[1] as copia, (array_agg(d.denunciado_id))[1] as denunciado_id
    into v_g from moderacion.denuncias d
   where d.tipo = p_tipo and d.objetivo_id = p_objetivo_id and d.resolucion_id is not distinct from p_resolucion_id
     and d.denunciado_id <> (select auth.uid());
  if v_g.personas = 0 then
    -- Otra persona la resolvió mientras tanto: la página muestra esa decisión.
    return moderacion.error_live('NO_ENCONTRADA', 'No hay denuncias pendientes.') || jsonb_build_object('resolucion_id',
      (select r.id from moderacion.denuncias_resueltas r
        where p_resolucion_id is null and r.tipo = p_tipo and r.objetivo_id = p_objetivo_id
          and r.denunciado_id <> (select auth.uid())
        order by r.resuelta_en desc, r.id limit 1));
  end if;
  select * into v_u from public.usuarios where id = v_g.denunciado_id;
  select * into v_r from moderacion.denuncias_resueltas where id = p_resolucion_id;
  if p_resolucion_id is null then
    v_medidas := moderacion.medidas_denuncia(p_tipo, p_objetivo_id, v_u.id);
  end if;
  return jsonb_build_object('ok', true, 'denuncia', jsonb_build_object(
    'tipo', p_tipo, 'objetivo_id', p_objetivo_id, 'titulo', v_g.copia,
    'estado', moderacion.estado_denunciado(p_tipo, p_objetivo_id),
    'personas', v_g.personas, 'sin_detalle', v_g.sin_detalle, 'hasta', v_g.hasta,
    'motivos', (select jsonb_agg(jsonb_build_object('motivo', m.motivo, 'total', m.total) order by m.total desc, m.motivo)
                  from (select d.motivo, count(*) as total from moderacion.denuncias d
                         where d.tipo = p_tipo and d.objetivo_id = p_objetivo_id
                           and d.resolucion_id is not distinct from p_resolucion_id group by d.motivo) m),
    'dichos', coalesce((select jsonb_agg(jsonb_build_object('texto', x.detalle, 'nombre', x.nombre_completo,
                          'creado_en', x.creado_en) order by x.id desc)
                 from (select d.id, d.detalle, u.nombre_completo, d.creado_en
                         from moderacion.denuncias d join public.usuarios u on u.id = d.denunciante_id
                        where d.tipo = p_tipo and d.objetivo_id = p_objetivo_id and d.detalle is not null
                          and d.resolucion_id is not distinct from p_resolucion_id
                        order by d.id desc limit 50) x), '[]'::jsonb),
    'subasta', (select jsonb_build_object('foto', p.fotos -> 0, 'precio', s.precio_actual, 'moneda', s.moneda, 'pujas', s.total_pujas)
                  from public.subastas s join public.productos p on p.id = s.producto_id
                 where p_tipo = 'subasta' and s.id = p_objetivo_id),
    'live', (select jsonb_build_object('id', l.id, 'titulo', l.titulo, 'estado', l.estado,
                      'vendedor', (select nombre_completo from public.usuarios where id = l.vendedor_id))
               from public.lives l
              where (p_tipo = 'live' and l.id = p_objetivo_id)
                 or (p_tipo = 'mensaje' and l.id = (select m.live_id from public.live_mensajes m where m.id = p_objetivo_id))),
    'mensaje_en', (select m.created_at from public.live_mensajes m where p_tipo = 'mensaje' and m.id = p_objetivo_id),
    -- Lo que se puede sacar del live (lo reservado o vendido sigue).
    'productos', case when 'sacar_producto' = any (v_medidas) then coalesce((
        select jsonb_agg(jsonb_build_object('id', lp.id, 'titulo', p.titulo, 'precio', lp.precio) order by lp.orden, lp.id)
          from public.live_productos lp join public.productos p on p.id = lp.producto_id
         where lp.live_id = p_objetivo_id and lp.quitado_en is null and lp.estado::text not in ('reservado', 'vendido')
           and p.estado::text not in ('reservado', 'vendido', 'vendido_externamente')), '[]'::jsonb) else '[]'::jsonb end,
    'cuenta', jsonb_build_object('id', v_u.id, 'nombre', v_u.nombre_completo, 'usuario', v_u.nombre_usuario,
      'estado', moderacion.estado_denunciado('cuenta', v_u.id),
      'ventas', (select count(*) from public.ordenes where vendedor_id = v_u.id and estado in ('entregado', 'completada')),
      'reclamos', (select count(*) from public.reclamos r join public.ordenes o on o.id = r.orden_id
                    where o.vendedor_id = v_u.id and r.estado = 'abierto'),
      'verificada', exists (select 1 from moderacion.verificaciones where usuario_id = v_u.id and estado = 'verificada'),
      'anteriores', (select jsonb_build_object('revisiones', count(*) filter (where accion = 'en_revision'),
                        'cierres', count(*) filter (where accion = 'baneada'))
                       from moderacion.eventos where objetivo_id = v_u.id and objetivo_tipo = 'cuenta')),
    'medidas', to_jsonb(v_medidas),
    'puede_resolver', p_resolucion_id is null and moderacion.bloqueo_sobre(v_u.id) is null,
    'resolucion', case when v_r.id is not null then jsonb_build_object('accion', v_r.accion, 'texto', v_r.texto,
      'en', v_r.resuelta_en, 'por', (select nombre_completo from public.usuarios where id = v_r.resuelta_por),
      'es_mia', v_r.resuelta_por = (select auth.uid())) end));
end;
$$;

-- p_medida: descartar | ocultar | cancelar | cortar | sacar_producto | revisar_cuenta | cerrar_cuenta.
-- Cada medida es la que ya existe, con sus reglas, su evento y su aviso. p_hasta: la última denuncia leída.
create function public.resolver_denuncias(p_tipo text, p_objetivo_id uuid, p_medida text, p_texto text,
  p_hasta bigint default null, p_live_producto_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
  v_texto text := nullif(moderacion.limpiar_texto(p_texto), '');
  v_denunciado uuid;
  v_personas integer;
  v_error jsonb;
  v_accion text;
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés hacer esto.');
  end if;
  if p_tipo is null or p_objetivo_id is null then
    return moderacion.error_live('NO_ENCONTRADA', 'No hay denuncias pendientes.');
  end if;
  if char_length(v_texto) > 500 or (v_texto is null and p_medida is distinct from 'descartar') then
    return moderacion.error_live('MOTIVO_INVALIDO', 'Escribí un motivo de hasta 500 caracteres.');
  end if;
  -- Dos personas del equipo a la vez: la segunda espera y se entera de que ya está resuelta.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.denuncias.' || p_tipo || p_objetivo_id, 0));
  -- Después, el candado de cuentas (orden general). Las medidas sobre la cuenta lo necesitan entero.
  if p_medida in ('revisar_cuenta', 'cerrar_cuenta') then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  else
    perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  end if;
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés hacer esto.');
  end if;
  -- Una medida tomada en otra parte del panel no usa el candado de la cosa: se la espera acá, antes de contar.
  -- Solo al descartar: las medidas toman después otros candados y podrían trabarse entre sí.
  if p_medida = 'descartar' then
    perform 1 from moderacion.denuncias where tipo = p_tipo and objetivo_id = p_objetivo_id and resolucion_id is null
     order by id for update;
  end if;
  select (array_agg(denunciado_id))[1], count(*) into v_denunciado, v_personas from moderacion.denuncias
   where tipo = p_tipo and objetivo_id = p_objetivo_id and resolucion_id is null and denunciado_id <> v_yo
     and (p_medida <> 'descartar' or p_hasta is null or id <= p_hasta);
  if v_personas = 0 then return moderacion.error_live('YA_RESUELTA', 'Estas denuncias ya se resolvieron.'); end if;
  v_error := moderacion.bloqueo_sobre(v_denunciado);
  if v_error is not null then return v_error; end if;

  if p_medida = 'descartar' then
    perform moderacion.cerrar_denuncias(p_tipo, p_objetivo_id, 'descartada', v_texto, v_yo, p_hasta);
    perform moderacion.registrar_evento(p_objetivo_id, 'denuncia', 'denuncias_descartadas', coalesce(v_texto,
      case when v_personas = 1 then 'Se descartó 1 denuncia.' else format('Se descartaron %s denuncias.', v_personas) end));
    return jsonb_build_object('ok', true);
  end if;

  if p_medida is null or p_medida <> all (moderacion.medidas_denuncia(p_tipo, p_objetivo_id, v_denunciado)) then
    return moderacion.error_live('ESTADO_INVALIDO', 'Esa medida ya no se puede tomar.');
  end if;
  case p_medida
    when 'ocultar' then
      v_accion := case p_tipo when 'subasta' then 'subasta_ocultada' else 'mensaje_ocultado' end;
      v_error := case p_tipo when 'subasta' then public.ocultar_subasta(p_objetivo_id, v_texto)
                   else public.ocultar_mensaje_live_admin(p_objetivo_id, v_texto) end;
    when 'cancelar' then
      v_accion := 'subasta_cancelada';
      v_error := public.cancelar_subasta_admin(p_objetivo_id, v_texto);
    when 'cortar' then
      v_accion := 'live_cortado';
      v_error := public.cortar_live_admin(p_objetivo_id, v_texto);
    when 'sacar_producto' then
      v_accion := 'producto_sacado';
      if not exists (select 1 from public.live_productos where id = p_live_producto_id and live_id = p_objetivo_id) then
        return moderacion.error_live('NO_ENCONTRADA', 'Elegí el producto.');
      end if;
      v_error := public.sacar_producto_live_admin(p_live_producto_id, v_texto);
    else
      v_accion := case p_medida when 'cerrar_cuenta' then 'baneada' else 'en_revision' end;
      if not public.moderar_cuenta(v_denunciado, v_accion, v_texto) then
        return moderacion.error_live('ESTADO_INVALIDO', 'Esa medida ya no se puede tomar.');
      end if;
      v_error := jsonb_build_object('ok', true);
  end case;
  if not (v_error ->> 'ok')::boolean then return v_error; end if;
  -- Lo que no cerró el evento: la medida fue sobre la cuenta o sobre un producto.
  perform moderacion.cerrar_denuncias(p_tipo, p_objetivo_id, v_accion, v_texto, v_yo);
  -- Ocultar lo ya oculto responde bien: si otra persona ganó, esta decisión no quedó guardada.
  if p_medida in ('ocultar', 'cancelar', 'cortar') and not exists (select 1 from moderacion.eventos
       where objetivo_id = p_objetivo_id and accion = v_accion and actor_id = v_yo and creado_en = now()) then
    return moderacion.error_live('YA_RESUELTA', 'Estas denuncias ya se resolvieron.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Lo que ya existía, más las denuncias. Pagos y soporte no las ve.
create or replace function moderacion.historial_visible(p_tipo text) returns boolean
language sql stable set search_path = '' as $$
  select (moderacion.tiene_nivel('pagos') and p_tipo <> 'denuncia') or (moderacion.tiene_nivel('moderador')
    and p_tipo in ('cuenta', 'publicacion', 'subasta', 'equipo', 'live', 'live_producto', 'mensaje', 'apelacion', 'denuncia'));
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
           when 'denuncia' then (select d.copia from moderacion.denuncias d
                                  where d.objetivo_id = e.objetivo_id order by d.id desc limit 1)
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
     -- La nota de un descarte puede nombrar a quien denunció.
     and (e.objetivo_tipo <> 'denuncia' or not exists (select 1 from moderacion.denuncias d
           where d.objetivo_id = e.objetivo_id and d.denunciado_id = (select auth.uid())))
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
      'denuncias', (select jsonb_build_object('total', count(distinct (d.tipo, d.objetivo_id)), 'desde', min(d.creado_en))
                      from moderacion.denuncias d
                     where d.resolucion_id is null and d.denunciado_id <> (select auth.uid())),
      'cierres_fallidos', (select count(*) from moderacion.cierres_fallidos c
                             join public.subastas s on s.id = c.subasta_id
                             join public.productos p on p.id = s.producto_id));
  end if;
  return v_r;
end;
$$;

revoke all on function moderacion.motivos_denuncia(text), moderacion.cerrar_denuncias(text, uuid, text, text, uuid, bigint),
  moderacion.denuncias_por_evento(), moderacion.estado_denunciado(text, uuid), moderacion.medidas_denuncia(text, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.mi_denuncia(text, uuid), public.denunciar(text, uuid, text, text),
  public.denuncias_admin(boolean), public.denuncia_admin(text, uuid, uuid),
  public.resolver_denuncias(text, uuid, text, text, bigint, uuid) from public, anon, authenticated, service_role;
grant execute on function public.mi_denuncia(text, uuid), public.denunciar(text, uuid, text, text),
  public.denuncias_admin(boolean), public.denuncia_admin(text, uuid, uuid),
  public.resolver_denuncias(text, uuid, text, text, bigint, uuid) to authenticated;
