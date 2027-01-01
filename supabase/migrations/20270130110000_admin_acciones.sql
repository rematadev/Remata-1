-- T2 a T5 del panel de administración: cuentas, publicaciones, lives, inicio, historial y avisos.

alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr', 'verificacion', 'equipo',
    'live', 'live_producto', 'mensaje'));
create index eventos_objetivo_idx on moderacion.eventos (objetivo_id, id desc);
create index eventos_actor_idx on moderacion.eventos (actor_id, id desc);

-- Lo que Remata ocultó o canceló. Es independiente de moderacion.pausas (cuenta en revisión):
-- reactivar la cuenta no borra estas filas.
create table moderacion.retiros (
  subasta_id uuid primary key references public.subastas(id) on delete cascade,
  producto_id uuid not null unique references public.productos(id) on delete cascade,
  estado text not null check (estado in ('oculta', 'cancelada')),
  -- Cómo estaba antes de ocultarla, para que sin pujas vuelva tal cual.
  estado_previo public.estado_subasta not null,
  producto_previo public.estado_producto not null,
  finalizada_previa timestamptz,
  archivado_previo timestamptz,
  creado_en timestamptz not null default now()
);

-- Productos que Remata sacó de un live: ni quien vende ni quien modera los vuelve a poner.
create table moderacion.live_productos_retirados (
  live_id uuid not null references public.lives(id) on delete cascade,
  producto_id uuid not null references public.productos(id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (live_id, producto_id)
);

revoke all on moderacion.retiros, moderacion.live_productos_retirados from public, anon, authenticated, service_role;

-- La visibilidad pública (políticas "sin_pausa") pasa a mirar también lo retirado.
create or replace function moderacion.sin_pausa(producto uuid, subasta uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists(select from moderacion.pausas where producto_id=producto or subasta_id=subasta)
    and not exists(select from moderacion.retiros r where r.producto_id=producto or r.subasta_id=subasta)
    and not exists(select from moderacion.resultados_en_revision
                   where resuelto_en is null and (producto_id=producto or subasta_id=subasta));
$$;

create or replace function public.mis_pausas()
returns table(id uuid, titulo text, precio_base numeric, moneda text)
language sql stable security definer set search_path = '' as $$
  select s.id,p.titulo,p.precio_base,s.moneda
  from moderacion.pausas a join public.subastas s on s.id=a.subasta_id and s.producto_id=a.producto_id
  join public.productos p on p.id=a.producto_id
  where a.resuelta_en is null and s.estado='cancelada' and p.estado='archivado'
    and s.vendedor_id=auth.uid() and p.vendedor_id=auth.uid() and public.mi_cuenta_remata_habilitada()
    and not exists(select from public.ordenes where subasta_id=s.id)
    and not exists(select from moderacion.resultados_en_revision where subasta_id=s.id)
    and not exists(select from moderacion.retiros r where r.subasta_id=s.id)
  order by a.creada_en desc,s.id;
$$;

create or replace function public.resolver_pausa(p_subasta_id uuid, p_accion text, p_horas integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  s public.subastas; p public.productos; producto uuid; destino uuid; inicio timestamptz;
begin
  if auth.uid() is null or p_accion is null or p_accion not in ('archivar','reiniciar') then return null; end if;
  if p_accion='reiniciar' and (p_horas is null or p_horas not in (1,3,6,12,24,72,168)) then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas',0));
  if not public.mi_cuenta_remata_habilitada() then return null; end if;
  select sub.* into s from public.subastas sub join moderacion.pausas a
    on a.subasta_id=sub.id and a.producto_id=sub.producto_id
    where sub.id=p_subasta_id and sub.vendedor_id=auth.uid() and sub.estado='cancelada'
    and a.resuelta_en is null for update of sub,a;
  -- Con la subasta ya bloqueada: lo que Remata retiró no se reinicia ni se archiva.
  if not found or exists(select from public.ordenes where subasta_id=s.id)
    or exists(select from moderacion.resultados_en_revision where subasta_id=s.id)
    or exists(select from moderacion.retiros r where r.subasta_id=s.id) then return null; end if;
  select * into p from public.productos where id=s.producto_id and vendedor_id=auth.uid() and estado='archivado' for update;
  if not found then return null; end if;
  destino:=s.id;
  if p_accion='reiniciar' then
    insert into public.productos(tienda_id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base,moneda,fotos)
      values(p.tienda_id,p.vendedor_id,p.categoria_id,p.subcategoria_id,p.titulo,p.descripcion,p.condicion,'en_subasta',p.precio_base,p.moneda,p.fotos)
      returning id into producto;
    inicio:=clock_timestamp();
    insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,precio_reserva,incremento_minimo,moneda,inicia_en,finaliza_en)
      values(producto,s.vendedor_id,'activa',p.precio_base,s.precio_reserva,s.incremento_minimo,s.moneda,inicio,inicio+make_interval(hours=>p_horas))
      returning id into destino;
  end if;
  update moderacion.pausas set resuelta_en=now() where subasta_id=s.id;
  insert into moderacion.eventos(actor_id,objetivo_id,objetivo_tipo,accion,motivo)
    values(auth.uid(),s.id,'subasta',p_accion,'Decisión del vendedor: '||destino::text);
  return destino;
end;
$$;

-- Nadie actúa sobre lo propio; sobre alguien del equipo, solo el Dueño. null = puede.
create function moderacion.bloqueo_sobre(p_usuario_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when p_usuario_id = (select auth.uid()) then
      moderacion.error_live('ES_PROPIA', 'No podés actuar sobre lo tuyo.')
    when moderacion.es_del_equipo(p_usuario_id) and not moderacion.tiene_nivel('dueno') then
      moderacion.error_live('ES_DEL_EQUIPO', 'Es de alguien del equipo: solo el Dueño puede actuar.')
  end;
$$;

-- Comprobaciones comunes de toda acción de contenido. El candado de cuentas va primero (orden general)
-- y el nivel se lee después: quitar a alguien del equipo no se cruza con su acción en curso.
create function moderacion.tomar_accion_contenido(p_motivo text) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés hacer esto.');
  end if;
  if char_length(moderacion.limpiar_texto(p_motivo)) not between 1 and 500 then
    return moderacion.error_live('MOTIVO_INVALIDO', 'Escribí un motivo de hasta 500 caracteres.');
  end if;
  return null;
end;
$$;

create function moderacion.registrar_evento(p_id uuid, p_tipo text, p_accion text, p_motivo text) returns void
language sql set search_path = '' as $$
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), p_id, p_tipo, p_accion, moderacion.limpiar_texto(p_motivo));
$$;

-- Un solo criterio para la lista y para las acciones.
create function moderacion.situacion_subasta(p_subasta_id uuid,
  out estado text, out retiro text, out vendida boolean, out retenida boolean, out pausada boolean,
  out puede_ocultar boolean, out puede_restaurar boolean, out puede_cancelar boolean)
language sql stable set search_path = '' as $$
  select
    case
      when x.vendida then 'vendida'
      when x.retiro = 'cancelada' then 'cancelada'
      when x.retiro = 'oculta' then
        case when x.total_pujas = 0 and x.estado_previo <> 'cancelada' then 'oculta' else 'frenada' end
      when x.pausada or x.retenida then 'frenada'
      when x.estado in ('activa', 'programada', 'pausada') then 'activa'
      else x.estado::text
    end,
    x.retiro, x.vendida, x.retenida, x.pausada,
    not x.vendida and x.retiro is null and not x.retenida
      and (x.estado in ('activa', 'programada', 'finalizada') or (x.estado = 'cancelada' and x.pausada)),
    coalesce(not x.vendida and x.retiro = 'oculta', false),
    not x.vendida and x.retiro is distinct from 'cancelada'
      and (x.retiro = 'oculta' or x.pausada or x.retenida or x.estado in ('activa', 'programada', 'finalizada'))
  from (
    select s.estado, s.total_pujas, r.estado as retiro, r.estado_previo,
           (exists (select 1 from public.ordenes o where o.subasta_id = s.id or o.producto_id = s.producto_id)
             or exists (select 1 from public.live_reservas v where v.producto_id = s.producto_id and v.estado = 'abierta')
             or p.estado in ('reservado', 'vendido', 'vendido_externamente')
             -- Venció con ganador y falta la orden (el mismo criterio del cierre). Lo retenido se puede cancelar.
             or (s.estado = 'activa' and s.finaliza_en <= clock_timestamp()
                 and s.ganador_id is not null and s.total_pujas > 0
                 and (s.precio_reserva is null or s.precio_actual >= s.precio_reserva)
                 and not exists (select 1 from moderacion.resultados_en_revision v
                                  where v.subasta_id = s.id and v.resuelto_en is null))) as vendida,
           exists (select 1 from moderacion.resultados_en_revision v
                    where v.subasta_id = s.id and v.resuelto_en is null) as retenida,
           exists (select 1 from moderacion.pausas a where a.subasta_id = s.id and a.resuelta_en is null) as pausada
      from public.subastas s
      join public.productos p on p.id = s.producto_id
      left join moderacion.retiros r on r.subasta_id = s.id
     where s.id = p_subasta_id
  ) x;
$$;

-- Saca el producto de los lives que todavía pueden ofrecerlo.
create function moderacion.sacar_de_lives(p_producto_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.lives l set producto_mostrado_id = null
   where l.estado <> 'finalizado'
     and l.producto_mostrado_id in (select id from public.live_productos where producto_id = p_producto_id);
  update public.live_productos lp set quitado_en = clock_timestamp()
    from public.lives l
   where l.id = lp.live_id and l.estado <> 'finalizado'
     and lp.producto_id = p_producto_id and lp.quitado_en is null;
end;
$$;

-- Bloquea en el orden general: subasta, lives, producto. Una puja o el cierre en curso se esperan;
-- los que llegan después releen la subasta ya cancelada.
create function moderacion.tomar_subasta_admin(p_subasta_id uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_subasta public.subastas%rowtype;
begin
  select * into v_subasta from public.subastas where id = p_subasta_id for update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Subasta no encontrada.'); end if;
  perform 1 from public.lives l
    where l.id in (select live_id from public.live_productos where producto_id = v_subasta.producto_id)
    order by l.id for no key update;
  perform 1 from public.live_productos where producto_id = v_subasta.producto_id order by id for update;
  perform 1 from public.productos where id = v_subasta.producto_id for update;
  return moderacion.bloqueo_sobre(v_subasta.vendedor_id);
end;
$$;

-- Quien pujó se entera, sin el motivo. Un aviso por persona y subasta: el último reemplaza al anterior.
create function moderacion.avisar_postores(p_subasta_id uuid, p_mensaje text) returns void
language sql set search_path = '' as $$
  insert into public.avisos_postores (usuario_id, subasta_id, producto_id, mensaje)
  select distinct pj.comprador_id, s.id, s.producto_id, format(p_mensaje, pr.titulo)
    from public.subastas s
    join public.productos pr on pr.id = s.producto_id
    join public.pujas pj on pj.subasta_id = s.id
   where s.id = p_subasta_id
  on conflict (usuario_id, subasta_id) do update
    set mensaje = excluded.mensaje, leido_en = null, created_at = now();
$$;

create function public.ocultar_subasta(p_subasta_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_sit record;
  v_subasta public.subastas%rowtype;
  v_producto public.productos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_subasta_admin(p_subasta_id);
  if v_error is not null then return v_error; end if;
  v_sit := moderacion.situacion_subasta(p_subasta_id);
  if v_sit.vendida then return moderacion.error_live('CON_VENTA', 'Ya tiene una venta: no se cambia.'); end if;
  if v_sit.retiro = 'oculta' then return jsonb_build_object('ok', true); end if;
  -- La adjudicación retenida ya tiene ganador: solo se puede cancelar.
  if v_sit.retenida and v_sit.retiro is null then
    return moderacion.error_live('CON_VENTA', 'Tiene una adjudicación en revisión: solo se puede cancelar.');
  end if;
  if not v_sit.puede_ocultar then
    return moderacion.error_live('ESTADO_INVALIDO', 'Esta subasta no se puede ocultar.');
  end if;

  select * into v_subasta from public.subastas where id = p_subasta_id;
  select * into v_producto from public.productos where id = v_subasta.producto_id;
  insert into moderacion.retiros (subasta_id, producto_id, estado, estado_previo, producto_previo,
    finalizada_previa, archivado_previo)
  values (v_subasta.id, v_producto.id, 'oculta', v_subasta.estado, v_producto.estado,
    v_subasta.finalizada_real_en, v_producto.archivado_inactivo_en);
  perform moderacion.sacar_de_lives(v_producto.id);
  -- Cancelada y archivada: nadie puja, el cierre no la toma y quien vende no la republica ni la recupera.
  update public.subastas set estado = 'cancelada', finalizada_real_en = coalesce(finalizada_real_en, clock_timestamp())
   where id = v_subasta.id;
  update public.productos set estado = 'archivado', archivado_inactivo_en = null where id = v_producto.id;
  -- Con pujas no vuelve igual: al restaurarla, quien vende la reinicia o la archiva.
  if v_subasta.estado <> 'finalizada' then
    perform moderacion.avisar_postores(v_subasta.id, 'Remata ocultó la subasta de "%s". Tu puja ya no cuenta.');
  end if;
  perform moderacion.registrar_evento(v_subasta.id, 'subasta', 'subasta_ocultada', p_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

-- {ok, frenada}: frenada = no vuelve sola, quien vende la reinicia o la archiva.
create function public.restaurar_subasta(p_subasta_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_retiro moderacion.retiros%rowtype;
  v_subasta public.subastas%rowtype;
  v_sit record;
  v_frenada boolean;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_subasta_admin(p_subasta_id);
  if v_error is not null then return v_error; end if;
  v_sit := moderacion.situacion_subasta(p_subasta_id);
  if v_sit.vendida then return moderacion.error_live('CON_VENTA', 'Ya tiene una venta: no se cambia.'); end if;
  select * into v_retiro from moderacion.retiros where subasta_id = p_subasta_id;
  if not found then
    if (select accion from moderacion.eventos where objetivo_id = p_subasta_id
          and accion in ('subasta_ocultada', 'subasta_restaurada', 'subasta_cancelada')
         order by id desc limit 1) = 'subasta_restaurada' then
      return jsonb_build_object('ok', true, 'frenada', v_sit.pausada);
    end if;
    return moderacion.error_live('ESTADO_INVALIDO', 'Esta subasta no está oculta.');
  end if;
  if v_retiro.estado <> 'oculta' then
    return moderacion.error_live('ESTADO_INVALIDO', 'Una subasta cancelada no se restaura.');
  end if;

  select * into v_subasta from public.subastas where id = p_subasta_id;
  delete from moderacion.retiros where subasta_id = p_subasta_id;
  if v_retiro.estado_previo = 'cancelada' then
    -- Ya estaba frenada por la cuenta en revisión: esa pausa sigue como estaba.
    v_frenada := true;
  elsif v_retiro.estado_previo <> 'finalizada' and (v_subasta.total_pujas > 0
      or v_subasta.finaliza_en <= clock_timestamp()
      -- Restaurar no publica lo de una cuenta todavía restringida.
      or exists (select 1 from moderacion.cuentas where usuario_id = v_subasta.vendedor_id)) then
    v_frenada := true;
    insert into moderacion.pausas (subasta_id, producto_id) values (v_subasta.id, v_subasta.producto_id)
    on conflict (subasta_id) do update set resuelta_en = null, creada_en = now();
  else
    v_frenada := false;
    update public.subastas set estado = v_retiro.estado_previo, finalizada_real_en = v_retiro.finalizada_previa
     where id = v_subasta.id;
    update public.productos set estado = v_retiro.producto_previo, archivado_inactivo_en = v_retiro.archivado_previo
     where id = v_subasta.producto_id;
  end if;
  perform moderacion.registrar_evento(p_subasta_id, 'subasta', 'subasta_restaurada', p_motivo);
  return jsonb_build_object('ok', true, 'frenada', v_frenada);
end;
$$;

create function public.cancelar_subasta_admin(p_subasta_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_sit record;
  v_subasta public.subastas%rowtype;
  v_producto public.productos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  v_error := moderacion.tomar_subasta_admin(p_subasta_id);
  if v_error is not null then return v_error; end if;
  v_sit := moderacion.situacion_subasta(p_subasta_id);
  if v_sit.vendida then return moderacion.error_live('CON_VENTA', 'Ya tiene una venta: no se cambia.'); end if;
  if v_sit.retiro = 'cancelada' then return jsonb_build_object('ok', true); end if;
  if not v_sit.puede_cancelar then
    return moderacion.error_live('ESTADO_INVALIDO', 'Esta subasta ya está cancelada.');
  end if;

  select * into v_subasta from public.subastas where id = p_subasta_id;
  select * into v_producto from public.productos where id = v_subasta.producto_id;
  insert into moderacion.retiros (subasta_id, producto_id, estado, estado_previo, producto_previo)
  values (v_subasta.id, v_producto.id, 'cancelada', v_subasta.estado, v_producto.estado)
  on conflict (subasta_id) do update set estado = 'cancelada';
  perform moderacion.sacar_de_lives(v_producto.id);
  update public.subastas set estado = 'cancelada', ganador_id = null,
         finalizada_real_en = coalesce(finalizada_real_en, clock_timestamp())
   where id = v_subasta.id;
  update public.productos set estado = 'archivado', archivado_inactivo_en = null where id = v_producto.id;
  update moderacion.pausas set resuelta_en = now() where subasta_id = v_subasta.id and resuelta_en is null;
  update moderacion.resultados_en_revision set resuelto_en = now()
   where subasta_id = v_subasta.id and resuelto_en is null;

  perform moderacion.avisar_postores(v_subasta.id, 'Remata canceló la subasta de "%s".');
  perform moderacion.registrar_evento(v_subasta.id, 'subasta', 'subasta_cancelada', p_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

-- Más nuevas primero, de a 50; p_antes_de = creada_en de la última recibida.
create function public.publicaciones_admin(p_busqueda text default null, p_estado text default null,
  p_usuario_id uuid default null, p_antes_de timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_busqueda text := lower(regexp_replace(moderacion.limpiar_texto(p_busqueda), '^@', ''));
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  if p_estado is not null and p_estado not in ('activa', 'oculta', 'frenada', 'cancelada', 'vendida') then
    return moderacion.error_live('ESTADO_INVALIDO', 'Filtro no válido.');
  end if;
  return jsonb_build_object('ok', true, 'publicaciones', coalesce((
    select jsonb_agg(t.fila order by t.creada_en desc, t.id) from (
      select s.id, s.created_at as creada_en, jsonb_build_object(
          'subasta_id', s.id, 'producto_id', p.id, 'titulo', p.titulo, 'foto', p.fotos -> 0,
          'vendedor_id', s.vendedor_id, 'vendedor_nombre', u.nombre_completo, 'vendedor_usuario', u.nombre_usuario,
          'precio', s.precio_actual, 'moneda', s.moneda, 'total_pujas', s.total_pujas, 'estado', e.estado,
          'motivo', case when e.retiro is not null or e.pausada then (
              select ev.motivo from moderacion.eventos ev where ev.objetivo_id = s.id
                 and ev.accion in ('subasta_ocultada', 'subasta_restaurada', 'subasta_cancelada')
               order by ev.id desc limit 1) end,
          'es_propia', s.vendedor_id = (select auth.uid()),
          'es_del_equipo', moderacion.es_del_equipo(s.vendedor_id),
          'puede_ocultar', a.puede and e.puede_ocultar,
          'puede_restaurar', a.puede and e.puede_restaurar,
          'puede_cancelar', a.puede and e.puede_cancelar,
          'creada_en', s.created_at, 'finaliza_en', s.finaliza_en) as fila
        from public.subastas s
        join public.productos p on p.id = s.producto_id
        join public.usuarios u on u.id = s.vendedor_id
       cross join lateral moderacion.situacion_subasta(s.id) e
       cross join lateral (select moderacion.bloqueo_sobre(s.vendedor_id) is null as puede) a
       where (p_usuario_id is null or s.vendedor_id = p_usuario_id)
         and (p_antes_de is null or s.created_at < p_antes_de)
         and (p_estado is null or e.estado = p_estado)
         and (v_busqueda = ''
           or strpos(lower(concat_ws(' ', p.titulo, u.nombre_usuario, u.nombre_completo)), v_busqueda) > 0
           or v_busqueda in (s.id::text, p.id::text))
       order by s.created_at desc, s.id
       limit 50
    ) t), '[]'::jsonb));
end;
$$;

revoke all on function moderacion.bloqueo_sobre(uuid), moderacion.avisar_postores(uuid, text), moderacion.tomar_accion_contenido(text),
  moderacion.registrar_evento(uuid, text, text, text), moderacion.situacion_subasta(uuid),
  moderacion.sacar_de_lives(uuid), moderacion.tomar_subasta_admin(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.ocultar_subasta(uuid, text), public.restaurar_subasta(uuid, text),
  public.cancelar_subasta_admin(uuid, text), public.publicaciones_admin(text, text, uuid, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.ocultar_subasta(uuid, text), public.restaurar_subasta(uuid, text),
  public.cancelar_subasta_admin(uuid, text), public.publicaciones_admin(text, text, uuid, timestamptz) to authenticated;

-- Lo retirado no cambia por fuera: restaurar no publica algo que nadie revisó.
create function moderacion.proteger_producto_retirado() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from moderacion.retiros where producto_id = old.id) then
    raise exception using errcode = '42501', message = 'Remata retiró esta publicación: no se puede cambiar.';
  end if;
  return new;
end;
$$;
revoke all on function moderacion.proteger_producto_retirado() from public, anon, authenticated, service_role;

create trigger zz_proteger_producto_retirado
before update on public.productos
for each row
when (current_user in ('authenticated', 'anon')
  and (old.titulo, old.descripcion, old.condicion, old.categoria_id, old.subcategoria_id, old.precio_base, old.moneda, old.fotos)
      is distinct from (new.titulo, new.descripcion, new.condicion, new.categoria_id, new.subcategoria_id, new.precio_base, new.moneda, new.fotos))
execute function moderacion.proteger_producto_retirado();

-- Tags: con motivo e historial. Sin motivo sigue andando la web anterior.
drop function public.quitar_tag_live(uuid, text);
create function public.quitar_tag_live(p_live_id uuid, p_clave text, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_vendedor uuid;
  v_motivo text := coalesce(p_motivo, 'Tag no permitido en Remata.');
begin
  perform moderacion.puede_actuar();
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No autorizado.');
  end if;
  if char_length(moderacion.limpiar_texto(v_motivo)) not between 1 and 500 then
    return moderacion.error_live('MOTIVO_INVALIDO', 'Escribí un motivo de hasta 500 caracteres.');
  end if;
  select vendedor_id into v_vendedor from public.lives where id = p_live_id for update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_vendedor = (select auth.uid()) then
    return moderacion.error_live('ES_PROPIA', 'No podés sacar tags de tu propio live.');
  end if;
  if not moderacion.tiene_nivel('dueno') and moderacion.es_del_equipo(v_vendedor) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés actuar sobre alguien del equipo.');
  end if;
  if coalesce(btrim(p_clave), '') = '' or char_length(p_clave) > 200 then
    return moderacion.error_live('TAGS_INVALIDOS', 'Tag no válido.');
  end if;
  -- Se registra aunque el vendedor lo haya sacado recién: igual no puede volver a ponerlo.
  insert into moderacion.live_tags_retirados (live_id, clave, tag, admin_id)
  values (p_live_id, p_clave,
          coalesce((select t.tag from public.live_tags t where t.live_id = p_live_id and t.clave = p_clave), p_clave),
          auth.uid())
  on conflict do nothing;
  if found then
    perform moderacion.registrar_evento(p_live_id, 'live', 'tag_quitado', v_motivo);
  end if;
  delete from public.live_tags where live_id = p_live_id and clave = p_clave;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.quitar_tag_live(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.quitar_tag_live(uuid, text, text) to authenticated;

-- Lives.

create or replace function moderacion.agregar_producto_live(p_live_id uuid, p_producto_id uuid, p_precio numeric, p_accion text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_producto public.productos%rowtype;
  v_precio numeric := round(p_precio, 2);
  v_id uuid;
  v_item public.live_productos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.tomar_live_productos(p_live_id);
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  if exists (select 1 from moderacion.live_productos_retirados where live_id = p_live_id and producto_id = p_producto_id) then
    return moderacion.error_live('PRODUCTO_RETIRADO', 'Remata sacó este producto del live.');
  end if;
  select * into v_item from public.live_productos where live_id = p_live_id and producto_id = p_producto_id for update;
  select * into v_producto from public.productos where id = p_producto_id and vendedor_id = v_live.vendedor_id for update;
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  if v_producto.estado not in ('borrador', 'activo_precio_fijo', 'en_subasta') then
    return moderacion.error_live('PRODUCTO_NO_DISPONIBLE', 'Este producto no está disponible para la venta.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 9999999999.99 then
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if v_precio <= moderacion.puja_mas_alta(p_producto_id) then
    return moderacion.error_live('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.');
  end if;
  if v_item.id is null then
    insert into public.live_productos (live_id, producto_id, precio, moneda, orden)
    values (p_live_id, p_producto_id, v_precio, v_producto.moneda, moderacion.fin_lista_live(p_live_id))
    returning id into v_id;
  elsif v_item.quitado_en is not null then
    update public.live_productos
       set precio = v_precio, moneda = v_producto.moneda, orden = moderacion.fin_lista_live(p_live_id),
           salio_en = null, quitado_en = null
     where id = v_item.id returning id into v_id;
  else
    return moderacion.error_live('PRODUCTO_REPETIDO', 'El producto ya está en este live.');
  end if;
  perform moderacion.registrar_actividad_live(p_live_id, p_accion, v_id);
  return jsonb_build_object('ok', true, 'live_producto_id', v_id);
end;
$$;

create or replace function public.listar_catalogo_moderacion_live(p_live_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_productos jsonb;
begin
  if not public.mi_cuenta_remata_habilitada() then
    if auth.uid() is null then return moderacion.error_live('SIN_SESION', 'Necesitás iniciar sesión.'); end if;
    return moderacion.error_live('CUENTA_RESTRINGIDA', 'Tu cuenta está suspendida.');
  end if;
  if not (moderacion.es_dueno_live(p_live_id) or moderacion.permiso_live(p_live_id, 'productos')) then
    return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('producto_id', p.id, 'titulo', p.titulo, 'fotos', p.fotos,
    'precio_base', p.precio_base, 'puja_mas_alta', moderacion.puja_mas_alta(p.id)) order by p.titulo, p.id), '[]'::jsonb)
  into v_productos from public.lives l join public.productos p on p.vendedor_id = l.vendedor_id
  where l.id = p_live_id and l.estado <> 'finalizado' and p.estado in ('borrador', 'activo_precio_fijo', 'en_subasta')
    and not exists (select from public.live_productos lp where lp.live_id = l.id and lp.producto_id = p.id and lp.quitado_en is null)
    and not exists (select from moderacion.live_productos_retirados r where r.live_id = l.id and r.producto_id = p.id);
  return jsonb_build_object('ok', true, 'productos', v_productos);
end;
$$;

-- Para mostrar el botón "Moderar" en un live. No da ningún permiso del moderador de quien vende.
create function public.puede_moderar_live(p_live_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select moderacion.tiene_nivel('moderador') and exists (
    select 1 from public.lives l where l.id = p_live_id and moderacion.bloqueo_sobre(l.vendedor_id) is null);
$$;

-- El mismo cambio de estado que hace quien vende: los triggers limpian el canal de video, caducan
-- invitaciones y reinician actividad. Reservas y ventas siguen. Un live finalizado no se reabre.
create function public.cortar_live_admin(p_live_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_live public.lives%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id for update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Live no encontrado.'); end if;
  v_error := moderacion.bloqueo_sobre(v_live.vendedor_id);
  if v_error is not null then return v_error; end if;
  if v_live.estado = 'finalizado' then
    if exists (select 1 from moderacion.eventos where objetivo_id = p_live_id and accion = 'live_cortado') then
      return jsonb_build_object('ok', true);
    end if;
    return moderacion.error_live('ESTADO_INVALIDO', 'Este live ya finalizó.');
  end if;
  update public.lives set estado = 'finalizado', finalizado_en = clock_timestamp() where id = p_live_id;
  perform moderacion.registrar_evento(p_live_id, 'live', 'live_cortado', p_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

create function public.ocultar_mensaje_live_admin(p_mensaje_id uuid, p_motivo text) returns jsonb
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
  if exists (select 1 from moderacion.eventos where objetivo_id = p_mensaje_id and accion = 'mensaje_ocultado') then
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

create function public.sacar_producto_live_admin(p_live_producto_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_item public.live_productos%rowtype;
  v_live public.lives%rowtype;
  v_estado public.estado_producto;
begin
  if v_error is not null then return v_error; end if;
  select * into v_item from public.live_productos where id = p_live_producto_id;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Producto no encontrado.'); end if;
  perform 1 from public.subastas where producto_id = v_item.producto_id for update;
  select * into v_live from public.lives where id = v_item.live_id for no key update;
  select * into v_item from public.live_productos where id = p_live_producto_id for update;
  select estado into v_estado from public.productos where id = v_item.producto_id for share;
  v_error := moderacion.bloqueo_sobre(v_live.vendedor_id);
  if v_error is not null then return v_error; end if;
  if exists (select 1 from moderacion.live_productos_retirados
              where live_id = v_item.live_id and producto_id = v_item.producto_id) then
    return jsonb_build_object('ok', true);
  end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_INVALIDO', 'Este live ya finalizó.');
  end if;
  if v_item.estado in ('reservado', 'vendido') or v_estado in ('reservado', 'vendido', 'vendido_externamente') then
    return moderacion.error_live('CON_VENTA', 'Ya está reservado o vendido: esa venta sigue.');
  end if;
  insert into moderacion.live_productos_retirados (live_id, producto_id) values (v_item.live_id, v_item.producto_id);
  update public.live_productos set quitado_en = coalesce(quitado_en, clock_timestamp()) where id = v_item.id;
  -- El cambio del live hace que las pantallas recarguen la lista.
  update public.lives set producto_mostrado_id = nullif(producto_mostrado_id, v_item.id) where id = v_live.id;
  perform moderacion.registrar_evento(v_item.id, 'live_producto', 'producto_sacado', p_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

-- Cuentas.

create function public.cuenta_admin(p_usuario_id uuid) returns jsonb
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
               where e.objetivo_id = p_usuario_id and e.objetivo_tipo in ('cuenta', 'equipo')
               order by e.id desc limit 50) h
    ), '[]'::jsonb));
end;
$$;

create function public.cuentas_en_revision_admin() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (moderacion.tiene_nivel('moderador') or moderacion.tiene_nivel('pagos')) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'cuentas', coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', u.id, 'nombre', u.nombre_completo, 'usuario', u.nombre_usuario,
        'motivo', (select e.motivo from moderacion.eventos e
                    where e.objetivo_id = u.id and e.objetivo_tipo = 'cuenta' order by e.id desc limit 1),
        'desde', c.actualizado_en)
      order by c.actualizado_en, u.id)
      from moderacion.cuentas c join public.usuarios u on u.id = c.usuario_id
     where c.estado = 'en_revision'
  ), '[]'::jsonb));
end;
$$;

-- Inicio: cada clave sale solo si corresponde al nivel y con el criterio de su lista.
create function public.pendientes_admin() returns jsonb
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
      'cierres_fallidos', (select count(*) from moderacion.cierres_fallidos c
                             join public.subastas s on s.id = c.subasta_id
                             join public.productos p on p.id = s.producto_id));
  end if;
  return v_r;
end;
$$;

-- Historial. La lista del Moderador es cerrada: un tipo de evento nuevo no se le muestra hasta agregarlo.
create function moderacion.historial_visible(p_tipo text) returns boolean
language sql stable set search_path = '' as $$
  select moderacion.tiene_nivel('pagos') or (moderacion.tiene_nivel('moderador')
    and p_tipo in ('cuenta', 'publicacion', 'subasta', 'equipo', 'live', 'live_producto', 'mensaje'));
$$;

drop function public.historial_admin();
create function public.historial_admin(p_persona uuid default null, p_accion text default null,
  p_desde timestamptz default null, p_hasta timestamptz default null, p_antes_de bigint default null)
returns table(id bigint, actor_id uuid, objetivo_id uuid, objetivo_tipo text, accion text, motivo text,
  creado_en timestamptz, actor_nombre text, sobre text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.actor_id, e.objetivo_id, e.objetivo_tipo, e.accion, e.motivo, e.creado_en,
         (select u.nombre_completo from public.usuarios u where u.id = e.actor_id),
         case e.objetivo_tipo
           when 'cuenta' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'equipo' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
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

-- Para el filtro "Persona": quienes aparecen en lo que este nivel puede ver, sin las decisiones de vendedores.
create function public.personas_historial_admin() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (moderacion.tiene_nivel('moderador') or moderacion.tiene_nivel('pagos')) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'personas', coalesce((
    select jsonb_agg(jsonb_build_object('id', u.id, 'nombre', u.nombre_completo, 'usuario', u.nombre_usuario)
             order by u.nombre_completo, u.id)
      from public.usuarios u
     where exists (select 1 from moderacion.eventos e
                    where e.actor_id = u.id and e.accion not in ('reiniciar', 'archivar')
                      and moderacion.historial_visible(e.objetivo_tipo))
  ), '[]'::jsonb));
end;
$$;

-- La persona afectada. Sin comprobar la restricción a propósito: es donde lee por qué.
create function public.mi_situacion_remata() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
  v_cuenta record;
  v_equipo record;
  v_niveles text[];
begin
  if v_yo is null then return moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.'); end if;
  select accion, motivo, creado_en into v_cuenta from moderacion.eventos
   where objetivo_id = v_yo and objetivo_tipo = 'cuenta' order by id desc limit 1;
  select accion, motivo, creado_en into v_equipo from moderacion.eventos
   where objetivo_id = v_yo and objetivo_tipo = 'equipo' order by id desc limit 1;
  select niveles into v_niveles from moderacion.administradores where usuario_id = v_yo;
  return jsonb_build_object('ok', true,
    'cuenta', jsonb_build_object(
      'estado', coalesce((select estado from moderacion.cuentas where usuario_id = v_yo), 'habilitada'),
      'accion', v_cuenta.accion, 'motivo', v_cuenta.motivo, 'desde', v_cuenta.creado_en),
    'equipo', case when v_niveles is not null or v_equipo.accion is not null then
      jsonb_build_object('niveles', coalesce(v_niveles, '{}'), 'accion', v_equipo.accion,
        'motivo', v_equipo.motivo, 'desde', v_equipo.creado_en) end);
end;
$$;

-- Las 50 más nuevas sobre lo propio. "vigente" = es lo último que pasó con ese objetivo.
create function public.mis_avisos_remata() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
begin
  if v_yo is null then return moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.'); end if;
  return jsonb_build_object('ok', true, 'avisos', coalesce((
    with mios as (
      select s.id as objetivo_id, p.titulo, null::text as detalle, null::uuid as live_id, null::uuid as producto_id
        from public.subastas s join public.productos p on p.id = s.producto_id
       where s.vendedor_id = v_yo
      union all
      select l.id, l.titulo, null, l.id, null from public.lives l where l.vendedor_id = v_yo
      union all
      select lp.id, l.titulo, p.titulo, l.id, lp.producto_id from public.live_productos lp
        join public.lives l on l.id = lp.live_id join public.productos p on p.id = lp.producto_id
       where l.vendedor_id = v_yo
      union all
      select m.id, l.titulo, m.texto, l.id, null from public.live_mensajes m join public.lives l on l.id = m.live_id
       where m.usuario_id = v_yo
    ), avisos as (
      select e.id, e.accion, e.objetivo_tipo, e.objetivo_id, m.titulo,
             -- El retiro del tag y su evento salen de la misma transacción.
             case when e.accion = 'tag_quitado' then (select string_agg(r.tag, ', ') from moderacion.live_tags_retirados r
                    where r.live_id = e.objetivo_id and r.retirado_en = e.creado_en)
               else m.detalle end as detalle,
             m.live_id, m.producto_id, e.motivo, e.creado_en,
             e.id = max(e.id) over (partition by e.objetivo_id) as vigente
        from mios m join moderacion.eventos e on e.objetivo_id = m.objetivo_id
       where e.accion in ('subasta_ocultada', 'subasta_restaurada', 'subasta_cancelada',
                          'live_cortado', 'producto_sacado', 'mensaje_ocultado', 'tag_quitado')
    )
    select jsonb_agg(to_jsonb(t) order by t.id desc)
      from (select * from avisos order by id desc limit 50) t
  ), '[]'::jsonb));
end;
$$;

revoke all on function moderacion.historial_visible(text) from public, anon, authenticated, service_role;
revoke all on function public.puede_moderar_live(uuid), public.cortar_live_admin(uuid, text),
  public.ocultar_mensaje_live_admin(uuid, text), public.sacar_producto_live_admin(uuid, text),
  public.cuenta_admin(uuid), public.cuentas_en_revision_admin(), public.pendientes_admin(),
  public.historial_admin(uuid, text, timestamptz, timestamptz, bigint), public.personas_historial_admin(),
  public.mi_situacion_remata(), public.mis_avisos_remata()
  from public, anon, authenticated, service_role;
grant execute on function public.puede_moderar_live(uuid), public.cortar_live_admin(uuid, text),
  public.ocultar_mensaje_live_admin(uuid, text), public.sacar_producto_live_admin(uuid, text),
  public.cuenta_admin(uuid), public.cuentas_en_revision_admin(), public.pendientes_admin(),
  public.historial_admin(uuid, text, timestamptz, timestamptz, bigint), public.personas_historial_admin(),
  public.mi_situacion_remata(), public.mis_avisos_remata() to authenticated;
