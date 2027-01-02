-- Silenciar en los chats de los lives: la persona sigue mirando y comprando, pero no escribe.

alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr', 'verificacion', 'equipo',
    'live', 'live_producto', 'mensaje', 'apelacion', 'denuncia', 'silencio'));

create table moderacion.silencios (
  id uuid primary key default extensions.gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete restrict,
  -- null = todos los lives, y entonces vence en "hasta"; si no, vale mientras dure ese live.
  live_id uuid references public.lives (id) on delete cascade,
  desde timestamptz not null default clock_timestamp(),
  hasta timestamptz,
  motivo text not null check (char_length(motivo) between 1 and 500),
  silenciado_por uuid not null,
  levantado_en timestamptz,
  levantado_por uuid,
  -- Lo cerró otro silencio más largo.
  reemplazado boolean not null default false,
  mensajes_ocultados uuid[] not null default '{}',
  check ((live_id is null) = (hasta is not null))
);
create index silencios_usuario_idx on moderacion.silencios (usuario_id, desde desc);
create index silencios_mensajes_idx on moderacion.silencios using gin (mensajes_ocultados);
alter table moderacion.silencios enable row level security;
revoke all on moderacion.silencios from public, anon, authenticated, service_role;

-- El que corre ahora: primero el general que más dura, si no el del live. p_live_id null = cualquier live.
create function moderacion.silencio_que_corre(p_usuario_id uuid, p_live_id uuid) returns moderacion.silencios
language sql volatile set search_path = '' as $$
  select s.* from moderacion.silencios s
   where s.usuario_id = p_usuario_id and s.levantado_en is null
     and (s.hasta > clock_timestamp()
       or (s.live_id = coalesce(p_live_id, s.live_id)
           and exists (select 1 from public.lives l where l.id = s.live_id and l.estado <> 'finalizado')))
   order by (s.live_id is null) desc, s.hasta desc, s.desde desc
   limit 1;
$$;

-- Lo que Remata sacó del chat, de a uno o al silenciar (sin un aviso por mensaje).
create function moderacion.mensaje_retirado(p_mensaje_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from moderacion.eventos e where e.objetivo_id = p_mensaje_id and e.accion = 'mensaje_ocultado')
      or exists (select 1 from moderacion.silencios s where s.mensajes_ocultados @> array[p_mensaje_id]);
$$;

-- Quien llama ya pasó por tomar_accion_contenido. p_mensaje_id: el denunciado, que se oculta y lo cierra quien llama.
create function moderacion.silenciar(p_live_id uuid, p_usuario_id uuid, p_alcance text, p_motivo text,
  p_todos_los_mensajes boolean, p_mensaje_id uuid default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
  v_motivo text := moderacion.limpiar_texto(p_motivo);
  v_live public.lives%rowtype;
  v_error jsonb;
  v_ahora timestamptz;
  v_hasta timestamptz;
  v_general moderacion.silencios;
  v_ids uuid[];
  v_id uuid;
begin
  if p_alcance is null or p_alcance not in ('live', '24h', '7d') then
    return moderacion.error_live('ALCANCE_INVALIDO', 'Elegí por cuánto tiempo.');
  end if;
  -- Mismo orden que enviar_mensaje_live (el live y después la persona): al revés se traban.
  select * into v_live from public.lives where id = p_live_id for no key update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Live no encontrado.'); end if;
  v_error := coalesce(moderacion.bloqueo_sobre(p_usuario_id), moderacion.bloqueo_sobre(v_live.vendedor_id));
  if v_error is not null then return v_error; end if;
  if p_usuario_id = v_live.vendedor_id then
    return moderacion.error_live('ES_VENDEDORA', 'Es su propio live: para eso cortá el live.');
  end if;
  if not exists (select 1 from public.live_mensajes where live_id = p_live_id and usuario_id = p_usuario_id) then
    return moderacion.error_live('NO_ESCRIBIO', 'Esa persona no escribió en este live.');
  end if;
  if p_alcance = 'live' and v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_INVALIDO', 'Este live ya finalizó.');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.chat:' || p_usuario_id::text, 0));

  v_ahora := clock_timestamp();
  v_hasta := v_ahora + case p_alcance when '24h' then interval '24 hours' when '7d' then interval '7 days' end;
  select * into v_general from moderacion.silencios
   where usuario_id = p_usuario_id and live_id is null and levantado_en is null and hasta > v_ahora
   order by hasta desc limit 1;
  -- El margen hace que un doble toque no cuente como "más largo".
  if (v_general.id is not null and (v_hasta is null or v_general.hasta > v_hasta - interval '1 minute'))
     or (p_alcance = 'live' and exists (select 1 from moderacion.silencios
          where usuario_id = p_usuario_id and live_id = p_live_id and levantado_en is null)) then
    return moderacion.error_live('YA_SILENCIADA', 'Ya está silenciada.');
  end if;
  if v_hasta is not null then
    update moderacion.silencios set levantado_en = v_ahora, levantado_por = v_yo, reemplazado = true
     where usuario_id = p_usuario_id and live_id is null and levantado_en is null and hasta > v_ahora;
  end if;

  with ocultados as (
    update public.live_mensajes set oculto_en = v_ahora
     where live_id = p_live_id and usuario_id = p_usuario_id and oculto_en is null
       and (p_todos_los_mensajes or id = p_mensaje_id)
    returning id)
  select coalesce(array_agg(id order by id), '{}') into v_ids from ocultados;
  if cardinality(v_ids) > 0 then
    -- Realtime no avisa de filas que dejan de verse: el aviso viaja en el live.
    update public.lives set mensajes_ocultos = mensajes_ocultos || v_ids where id = p_live_id;
  end if;
  insert into moderacion.silencios (usuario_id, live_id, desde, hasta, motivo, silenciado_por, mensajes_ocultados)
  values (p_usuario_id, case when p_alcance = 'live' then p_live_id end, v_ahora, v_hasta, v_motivo, v_yo, v_ids)
  returning id into v_id;
  perform moderacion.cerrar_denuncias('mensaje', m, 'mensaje_ocultado', v_motivo, v_yo)
     from unnest(v_ids) m where m is distinct from p_mensaje_id;
  perform moderacion.registrar_evento(p_usuario_id, 'silencio', 'persona_silenciada', v_motivo);
  return jsonb_build_object('ok', true, 'silencio_id', v_id, 'hasta', v_hasta, 'ocultados', cardinality(v_ids));
end;
$$;

create function public.silenciar_chat_admin(p_live_id uuid, p_usuario_id uuid, p_alcance text, p_motivo text,
  p_ocultar_mensajes boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
begin
  if v_error is not null then return v_error; end if;
  return moderacion.silenciar(p_live_id, p_usuario_id, p_alcance, p_motivo, coalesce(p_ocultar_mensajes, false));
end;
$$;

create function public.levantar_silencio_admin(p_silencio_id uuid, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := coalesce(nullif(moderacion.limpiar_texto(p_motivo), ''), 'Se levantó el silencio.');
  v_error jsonb := moderacion.tomar_accion_contenido(v_motivo);
  v_s moderacion.silencios;
begin
  if v_error is not null then return v_error; end if;
  select * into v_s from moderacion.silencios where id = p_silencio_id;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Silencio no encontrado.'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.chat:' || v_s.usuario_id::text, 0));
  select * into v_s from moderacion.silencios where id = p_silencio_id for update;
  v_error := moderacion.bloqueo_sobre(v_s.usuario_id);
  if v_error is not null then return v_error; end if;
  if v_s.reemplazado then
    return moderacion.error_live('ESTADO_INVALIDO', 'Ese silencio cambió. Volvé a mirar.');
  end if;
  if v_s.levantado_en is not null then return jsonb_build_object('ok', true); end if;
  if v_s.hasta <= clock_timestamp()
     or exists (select 1 from public.lives l where l.id = v_s.live_id and l.estado = 'finalizado') then
    return moderacion.error_live('ESTADO_INVALIDO', 'Ese silencio ya terminó.');
  end if;
  update moderacion.silencios set levantado_en = clock_timestamp(), levantado_por = (select auth.uid()) where id = v_s.id;
  perform moderacion.registrar_evento(v_s.usuario_id, 'silencio', 'silencio_levantado', v_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

-- Quienes escribieron en el live, lo más nuevo primero.
create function public.personas_chat_admin(p_live_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_vendedor uuid;
  v_error jsonb;
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  select vendedor_id into v_vendedor from public.lives where id = p_live_id;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Live no encontrado.'); end if;
  v_error := moderacion.bloqueo_sobre(v_vendedor);
  if v_error is not null then return v_error; end if;
  return jsonb_build_object('ok', true, 'personas', coalesce((
    select jsonb_agg(jsonb_build_object('usuario_id', t.usuario_id, 'nombre', t.nombre, 'foto', t.foto,
             'ultimo_texto', t.texto, 'ultimo_en', t.ultimo_en, 'mensajes', t.mensajes,
             'silencio', case when s.id is not null then jsonb_build_object('id', s.id,
               'alcance', case when s.live_id is null then 'todos' else 'live' end, 'hasta', s.hasta) end)
           order by t.ultimo_en desc, t.usuario_id)
      from (select m.usuario_id,
                   (array_agg(m.autor_nombre order by m.created_at desc, m.id))[1] as nombre,
                   (array_agg(m.autor_foto order by m.created_at desc, m.id))[1] as foto,
                   (array_agg(m.texto order by m.created_at desc, m.id) filter (where m.oculto_en is null))[1] as texto,
                   max(m.created_at) as ultimo_en,
                   count(*) filter (where m.oculto_en is null) as mensajes
              from public.live_mensajes m
             where m.live_id = p_live_id and m.usuario_id <> v_vendedor and not moderacion.es_del_equipo(m.usuario_id)
             group by m.usuario_id
             order by ultimo_en desc, m.usuario_id
             limit 200) t
      left join lateral moderacion.silencio_que_corre(t.usuario_id, p_live_id) s on true
  ), '[]'::jsonb));
end;
$$;

-- Para la propia persona. No dice quién la silenció.
create function public.mi_silencio(p_live_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
  v_s moderacion.silencios;
begin
  if v_yo is null then return moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.'); end if;
  v_s := moderacion.silencio_que_corre(v_yo, p_live_id);
  return jsonb_build_object('ok', true, 'silencio', case when v_s.id is not null then jsonb_build_object(
    'alcance', case when v_s.live_id is null then 'todos' else 'live' end, 'hasta', v_s.hasta, 'motivo', v_s.motivo) end);
end;
$$;

-- Lo que ya existía, más el silencio.
create or replace function public.enviar_mensaje_live(p_live_id uuid, p_texto text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_texto text := regexp_replace(coalesce(p_texto, ''), '^\s+|\s+$', '', 'g');
  v_vendedor_id uuid;
  v_id uuid;
  v_silencio moderacion.silencios;
begin
  if v_error is not null then return v_error; end if;
  select vendedor_id into v_vendedor_id from public.lives where id = p_live_id and estado = 'en_vivo' for share;
  if not found then
    return moderacion.error_live('LIVE_NO_ACTIVO', 'El live no está al aire.');
  end if;
  if char_length(v_texto) not between 1 and 200 then
    return moderacion.error_live('MENSAJE_INVALIDO', 'El mensaje tiene que tener entre 1 y 200 caracteres.');
  end if;
  -- Serializa los envíos del mismo usuario para que el límite no se esquive en paralelo.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.chat:' || auth.uid()::text, 0));
  -- Con el candado tomado: un silencio en curso ya terminó de guardarse.
  v_silencio := moderacion.silencio_que_corre(auth.uid(), p_live_id);
  if v_silencio.id is not null then
    return moderacion.error_live('SILENCIADO', 'No podés escribir en este chat por ahora.')
      || jsonb_build_object('hasta', v_silencio.hasta, 'motivo', v_silencio.motivo);
  end if;
  if (select count(*) from public.live_mensajes
       where usuario_id = auth.uid() and created_at > clock_timestamp() - interval '10 seconds') >= 5 then
    return moderacion.error_live('LIMITE_MENSAJES', 'Estás escribiendo muy rápido. Esperá unos segundos.');
  end if;
  insert into public.live_mensajes (live_id, usuario_id, autor_nombre, texto, es_vendedor, es_moderador, autor_foto)
  values (p_live_id, auth.uid(), moderacion.nombre_corto(auth.uid()), v_texto, v_vendedor_id = auth.uid(),
    moderacion.permiso_live(p_live_id, 'chat'),
    (select foto_perfil from public.usuarios where id = auth.uid()))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'mensaje_id', v_id);
end;
$function$;

create or replace function public.ocultar_mensaje_live_admin(p_mensaje_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_mensaje public.live_mensajes%rowtype;
begin
  if v_error is not null then return v_error; end if;
  perform 1 from public.lives
    where id = (select live_id from public.live_mensajes where id = p_mensaje_id) for no key update;
  select * into v_mensaje from public.live_mensajes where id = p_mensaje_id for update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Mensaje no encontrado.'); end if;
  v_error := coalesce(moderacion.bloqueo_sobre(v_mensaje.usuario_id),
    moderacion.bloqueo_sobre((select vendedor_id from public.lives where id = v_mensaje.live_id)));
  if v_error is not null then return v_error; end if;
  if moderacion.mensaje_retirado(p_mensaje_id) then
    return jsonb_build_object('ok', true);
  end if;
  if v_mensaje.oculto_en is null then
    update public.live_mensajes set oculto_en = clock_timestamp() where id = p_mensaje_id;
    -- Realtime no avisa de filas que dejan de verse: el aviso viaja en el live.
    update public.lives set mensajes_ocultos = array_append(mensajes_ocultos, p_mensaje_id)
     where id = v_mensaje.live_id;
  end if;
  perform moderacion.registrar_evento(p_mensaje_id, 'mensaje', 'mensaje_ocultado', p_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.denunciar(p_tipo text, p_objetivo_id uuid, p_motivo text, p_detalle text default null) returns jsonb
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
         and not moderacion.mensaje_retirado(m.id);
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

create or replace function moderacion.medidas_denuncia(p_tipo text, p_objetivo_id uuid, p_denunciado uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  v_medidas text[] := '{}';
  v_cuenta text := moderacion.estado_denunciado('cuenta', p_denunciado);
  v_sit record;
  v_autor_vende boolean;
begin
  if moderacion.bloqueo_sobre(p_denunciado) is null then
    if p_tipo = 'subasta' then
      v_sit := moderacion.situacion_subasta(p_objetivo_id);
      if v_sit.puede_ocultar then v_medidas := v_medidas || 'ocultar'::text; end if;
      if v_sit.puede_cancelar then v_medidas := v_medidas || 'cancelar'::text; end if;
    elsif p_tipo = 'live' and exists (select 1 from public.lives where id = p_objetivo_id and estado <> 'finalizado') then
      v_medidas := array['cortar', 'sacar_producto'];
    elsif p_tipo = 'mensaje' then
      select m.usuario_id = l.vendedor_id into v_autor_vende
        from public.live_mensajes m join public.lives l on l.id = m.live_id
       where m.id = p_objetivo_id and moderacion.bloqueo_sobre(l.vendedor_id) is null;
      if found then
        if not moderacion.mensaje_retirado(p_objetivo_id) then v_medidas := v_medidas || 'ocultar'::text; end if;
        -- Con un silencio general de 24 horas o más corriendo no hay nada que sumar.
        if not v_autor_vende and not exists (select 1 from moderacion.silencios s
             where s.usuario_id = p_denunciado and s.live_id is null and s.levantado_en is null
               and s.hasta > clock_timestamp() + interval '24 hours' - interval '1 minute') then
          v_medidas := v_medidas || 'silenciar'::text;
        end if;
      end if;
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

-- p_medida suma silenciar (solo mensajes): oculta ese mensaje y silencia 24 horas en todos los lives.
create or replace function public.resolver_denuncias(p_tipo text, p_objetivo_id uuid, p_medida text, p_texto text,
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
    when 'silenciar' then
      v_accion := 'persona_silenciada';
      v_error := moderacion.silenciar((select live_id from public.live_mensajes where id = p_objetivo_id),
        v_denunciado, '24h', v_texto, false, p_objetivo_id);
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

-- Los silencios tienen tipo propio: Pagos y soporte no los ve.
create or replace function moderacion.historial_visible(p_tipo text) returns boolean
language sql stable set search_path = '' as $$
  select (moderacion.tiene_nivel('pagos') and p_tipo not in ('denuncia', 'silencio')) or (moderacion.tiene_nivel('moderador')
    and p_tipo in ('cuenta', 'publicacion', 'subasta', 'equipo', 'live', 'live_producto', 'mensaje', 'apelacion', 'denuncia', 'silencio'));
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
           when 'silencio' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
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
     -- A quien silenciaron no se le dice quién fue.
     and (e.objetivo_tipo <> 'silencio' or e.objetivo_id <> (select auth.uid()))
     and (p_persona is null or e.actor_id = p_persona)
     and (p_accion is null or e.accion = p_accion)
     and (p_desde is null or e.creado_en >= p_desde)
     and (p_hasta is null or e.creado_en < p_hasta)
     and (p_antes_de is null or e.id < p_antes_de)
   order by e.id desc limit 100;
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
  v_ve_silencios boolean;
  v_silencio moderacion.silencios;
begin
  if not (moderacion.tiene_nivel('moderador') or moderacion.tiene_nivel('pagos')) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  select * into v_usuario from public.usuarios where id = p_usuario_id;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Cuenta no encontrada.'); end if;
  v_estado := coalesce((select estado from moderacion.cuentas where usuario_id = p_usuario_id), 'habilitada');
  v_equipo := moderacion.es_del_equipo(p_usuario_id);
  v_ajena := not v_propia and not v_equipo;
  v_ve_silencios := not v_propia and moderacion.tiene_nivel('moderador');
  if v_ve_silencios then
    select * into v_silencio from moderacion.silencios s
     where s.id = (select c.id from moderacion.silencios c
       where c.usuario_id = p_usuario_id and c.levantado_en is null
         and (c.hasta > clock_timestamp()
           or exists (select 1 from public.lives l where l.id = c.live_id and l.estado <> 'finalizado'))
       order by (c.live_id is null) desc, c.hasta desc, c.desde desc limit 1);
  end if;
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
        or (v_estado = 'baneada' and moderacion.tiene_nivel('dueno'))))
    -- Solo quien puede verlos recibe estas claves.
    || case when v_ve_silencios then jsonb_build_object(
      'silencio', case when v_silencio.id is not null then jsonb_build_object('id', v_silencio.id,
        'alcance', case when v_silencio.live_id is null then 'todos' else 'live' end,
        'live_titulo', (select titulo from public.lives where id = v_silencio.live_id),
        'desde', v_silencio.desde, 'hasta', v_silencio.hasta, 'motivo', v_silencio.motivo,
        'por', (select nombre_completo from public.usuarios where id = v_silencio.silenciado_por)) end,
      'silencios_30d', (select count(*) from moderacion.silencios
        where usuario_id = p_usuario_id and not reemplazado and desde > now() - interval '30 days'))
      else '{}'::jsonb end,
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'accion', h.accion, 'motivo', h.motivo,
               'actor_nombre', h.nombre_completo, 'creado_en', h.creado_en) order by h.id desc)
        from (select e.id, e.accion, e.motivo, u.nombre_completo, e.creado_en
                from moderacion.eventos e left join public.usuarios u on u.id = e.actor_id
               where e.objetivo_id = p_usuario_id and (e.objetivo_tipo in ('cuenta', 'equipo', 'apelacion') or (v_ve_silencios and e.objetivo_tipo = 'silencio'))
               order by e.id desc limit 50) h
    ), '[]'::jsonb));
end;
$$;

revoke all on function moderacion.silencio_que_corre(uuid, uuid), moderacion.mensaje_retirado(uuid),
  moderacion.silenciar(uuid, uuid, text, text, boolean, uuid) from public, anon, authenticated, service_role;
revoke all on function public.silenciar_chat_admin(uuid, uuid, text, text, boolean), public.levantar_silencio_admin(uuid, text),
  public.personas_chat_admin(uuid), public.mi_silencio(uuid) from public, anon, authenticated, service_role;
grant execute on function public.silenciar_chat_admin(uuid, uuid, text, text, boolean), public.levantar_silencio_admin(uuid, text),
  public.personas_chat_admin(uuid), public.mi_silencio(uuid) to authenticated;
