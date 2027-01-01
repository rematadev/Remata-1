-- T1 del panel: niveles de administración, equipo y huecos cerrados.
-- Moderador de Remata: contenido. Pagos y soporte: plata, reclamos, QR e identidad. Dueño: todo.

alter table moderacion.administradores add column niveles text[] not null default '{dueno}'
  constraint administradores_niveles_check
  check (niveles in ('{dueno}', '{moderador}', '{pagos}', '{moderador,pagos}', '{pagos,moderador}'));

alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr', 'verificacion', 'equipo'));

-- El Dueño tiene todos los niveles. Una cuenta restringida no tiene ninguno.
create function moderacion.tiene_nivel(p_nivel text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(p_nivel in ('moderador', 'pagos', 'dueno'), false) and exists (
    select 1 from moderacion.administradores a
     where a.usuario_id = (select auth.uid())
       and (p_nivel = any (a.niveles) or 'dueno' = any (a.niveles))
       and not exists (select 1 from moderacion.cuentas c where c.usuario_id = a.usuario_id));
$$;
revoke all on function moderacion.tiene_nivel(text) from public, anon, authenticated, service_role;
-- Las políticas de lectura la evalúan como authenticated; sin uso del esquema no se puede llamar suelta.
grant execute on function moderacion.tiene_nivel(text) to authenticated;

-- Estar en el equipo vale aunque la cuenta esté restringida: sigue siendo alguien sobre quien no se actúa.
create function moderacion.es_del_equipo(p_usuario_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from moderacion.administradores where usuario_id = p_usuario_id);
$$;
revoke all on function moderacion.es_del_equipo(uuid) from public, anon, authenticated, service_role;

create function public.mis_niveles_remata() returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select a.niveles from moderacion.administradores a
     where a.usuario_id = (select auth.uid())
       and not exists (select 1 from moderacion.cuentas c where c.usuario_id = a.usuario_id)
  ), '{}'::text[]);
$$;
revoke all on function public.mis_niveles_remata() from public, anon, authenticated, service_role;
grant execute on function public.mis_niveles_remata() to authenticated;

create or replace function public.es_admin_remata() returns boolean
language sql stable security definer set search_path = ''
as $$
  select moderacion.tiene_nivel('dueno');
$$;
comment on function public.es_admin_remata() is
  'Solo Dueño. No usar para dar permisos nuevos: cada función pide su nivel con moderacion.tiene_nivel(); lo que quede sin revisar queda cerrado.';

-- Cuentas, publicaciones, lives y cierres: Moderador.

create or replace function public.buscar_cuentas_admin(p_busqueda text)
returns table(id uuid, nombre text, usuario text, estado text)
language sql stable security definer set search_path = '' as $$
  select u.id, u.nombre_completo, u.nombre_usuario, coalesce(c.estado, 'habilitada')
  from public.usuarios u left join moderacion.cuentas c on c.usuario_id=u.id
  where (select moderacion.tiene_nivel('moderador') or moderacion.tiene_nivel('pagos')) and (
    strpos(lower(concat_ws(' ',u.nombre_usuario,u.nombre_completo)),lower(btrim(p_busqueda)))>0
    or u.id::text=btrim(p_busqueda))
  order by u.nombre_completo,u.id limit 50;
$$;

-- Lo de plata, QR y carnets solo lo ve Pagos y soporte. La lista del Moderador es cerrada:
-- un tipo de evento nuevo no se le muestra hasta agregarlo acá.
create or replace function public.historial_admin()
returns table(actor_id uuid, objetivo_id uuid, objetivo_tipo text, accion text, motivo text, creado_en timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.actor_id,e.objetivo_id,e.objetivo_tipo,e.accion,e.motivo,e.creado_en
  from moderacion.eventos e
  where (select moderacion.tiene_nivel('pagos'))
     or ((select moderacion.tiene_nivel('moderador'))
         and e.objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'equipo'))
  order by e.creado_en desc,e.id desc limit 100;
$$;

create or replace function public.moderar_cuenta(p_usuario uuid,p_accion text,p_motivo text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.tiene_nivel('moderador') or p_usuario is null or p_usuario=auth.uid()
    or p_accion is null or p_accion not in ('en_revision','baneada','reactivar')
    or coalesce(length(btrim(p_motivo)),0) not between 1 and 500 then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.moderacion.cuentas',0));
  if not moderacion.tiene_nivel('moderador')
    or exists(select 1 from moderacion.administradores where usuario_id=p_usuario)
    or not exists(select 1 from public.usuarios where id=p_usuario) then return false; end if;
  -- Banear, y cualquier cambio sobre una cuenta baneada (también bajarla a revisión), es del Dueño.
  if not moderacion.tiene_nivel('dueno') and (p_accion='baneada'
    or exists(select 1 from moderacion.cuentas where usuario_id=p_usuario and estado='baneada')) then return false; end if;
  if p_accion='reactivar' then
    delete from moderacion.cuentas where usuario_id=p_usuario;
  else
    insert into moderacion.cuentas(usuario_id,estado) values(p_usuario,p_accion)
    on conflict(usuario_id) do update set estado=excluded.estado, actualizado_en=now()
      where moderacion.cuentas.estado<>excluded.estado;
  end if;
  if not found then return false; end if;
  insert into moderacion.eventos(actor_id,objetivo_id,objetivo_tipo,accion,motivo)
  values(auth.uid(),p_usuario,'cuenta',p_accion,btrim(p_motivo));
  return true;
end;
$$;

create or replace function public.listar_cierres_fallidos_admin() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.tiene_nivel('moderador') then
    return jsonb_build_object('ok', false, 'error', 'No autorizado.');
  end if;
  return jsonb_build_object('ok', true, 'cierres', coalesce((
    select jsonb_agg(to_jsonb(f) order by f.intentos desc, f.ultimo_intento_en desc, f.subasta_id)
      from (
        select c.subasta_id, p.titulo, c.sqlstate as codigo, c.restriccion,
               c.intentos, c.ultimo_intento_en, c.proximo_intento_en
          from moderacion.cierres_fallidos c
          join public.subastas s on s.id = c.subasta_id
          join public.productos p on p.id = s.producto_id
         order by c.intentos desc, c.ultimo_intento_en desc, c.subasta_id
         limit 100
      ) f
  ), '[]'::jsonb));
end;
$$;

create or replace function public.listar_tags_admin() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No autorizado.');
  end if;
  return jsonb_build_object('ok', true, 'lives', coalesce((
    select jsonb_agg(jsonb_build_object(
             'live_id', l.id, 'titulo', l.titulo, 'vendedor', moderacion.nombre_corto(l.vendedor_id),
             'tags', (select jsonb_agg(jsonb_build_object('clave', t.clave, 'tag', t.tag) order by t.orden)
                        from public.live_tags t where t.live_id = l.id))
           order by l.iniciado_en desc, l.id)
      from public.lives l
     where l.estado = 'en_vivo' and exists (select 1 from public.live_tags t where t.live_id = l.id)
  ), '[]'::jsonb));
end;
$$;

create or replace function public.quitar_tag_live(p_live_id uuid, p_clave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_vendedor uuid;
begin
  perform moderacion.puede_actuar();
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No autorizado.');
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
  delete from public.live_tags where live_id = p_live_id and clave = p_clave;
  return jsonb_build_object('ok', true);
end;
$$;

-- Casos, números, devoluciones, QR, evidencias e identidad: Pagos y soporte.

create or replace function public.casos_remata() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.tiene_nivel('pagos') then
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

create or replace function public.numeros_remata() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hoy timestamptz := date_trunc('day', now() at time zone 'America/La_Paz') at time zone 'America/La_Paz';
begin
  if not moderacion.tiene_nivel('pagos') then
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

create or replace function public.resolver_caso(p_orden_id uuid, p_decision text, p_explicacion text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_explicacion text := moderacion.limpiar_texto(p_explicacion);
  v_cobro public.cobros%rowtype;
  v_resolucion public.resoluciones%rowtype;
begin
  if v_error is not null then return v_error; end if;
  -- Nunca lo propio. Lo de alguien del equipo, solo el Dueño.
  if not moderacion.tiene_nivel('pagos') or exists (
    select 1 from public.ordenes where id = p_orden_id
       and ((select auth.uid()) in (comprador_id, vendedor_id) or (not moderacion.tiene_nivel('dueno')
         and (moderacion.es_del_equipo(comprador_id) or moderacion.es_del_equipo(vendedor_id))))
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

create or replace function public.marcar_pago_devuelto(p_pago_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_pago public.pagos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if not moderacion.tiene_nivel('pagos') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés hacer esto.');
  end if;
  select * into v_pago from public.pagos where id = p_pago_id for update;
  if not found then return moderacion.error_live('PAGO_NO_ENCONTRADO', 'Pago no encontrado.'); end if;
  if (select auth.uid()) in (v_pago.comprador_id, v_pago.vendedor_id) then
    return moderacion.error_live('ES_PROPIA', 'No podés marcar la devolución de un pago tuyo.');
  end if;
  if not moderacion.tiene_nivel('dueno')
     and (moderacion.es_del_equipo(v_pago.comprador_id) or moderacion.es_del_equipo(v_pago.vendedor_id)) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés actuar sobre alguien del equipo.');
  end if;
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

create or replace function public.qr_por_comprobar() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.tiene_nivel('pagos') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'qrs', coalesce((
    select jsonb_agg(jsonb_build_object(
        'qr_id', q.id, 'vendedor_id', q.vendedor_id, 'vendedor_nombre', u.nombre_completo,
        'vendedor_usuario', u.nombre_usuario, 'de_otra_persona', q.de_otra_persona,
        'titular_nombre', q.titular_nombre, 'imagen_path', q.imagen_path, 'contenido', q.contenido,
        'vence_en', q.vence_en, 'enviado_en', q.enviado_en, 'revision_vence_en', q.revision_vence_en,
        'atrasado', q.revision_vence_en <= clock_timestamp(),
        'rechazos_previos', (select coalesce(sum(a.rechazos), 0) from public.qr_vendedor a where a.vendedor_id = q.vendedor_id),
        'es_cambio', exists (select 1 from public.qr_vendedor a
                              where a.id = moderacion.qr_vigente(q.vendedor_id) and a.vence_en > moderacion.hoy()),
        'retenido', (select coalesce(sum(c.neto), 0) from public.cobros c
                      where c.vendedor_id = q.vendedor_id and c.estado in ('retenido', 'frenado', 'por_pagar')),
        'cuenta_suspendida', exists (select 1 from moderacion.cuentas m where m.usuario_id = q.vendedor_id),
        'puede_revisar', not moderacion.qr_es_parte(q))
      order by q.revision_vence_en)
      from public.qr_vendedor q join public.usuarios u on u.id = q.vendedor_id
     where q.estado = 'en_revision'), '[]'::jsonb));
end;
$$;

create or replace function moderacion.tomar_qr_admin(p_qr_id uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_qr public.qr_vendedor%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if not moderacion.tiene_nivel('pagos') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés revisar este QR.');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.qr', 0));
  select * into v_qr from public.qr_vendedor where id = p_qr_id for update;
  if not found then return moderacion.error_live('QR_NO_ENCONTRADO', 'QR no encontrado.'); end if;
  if moderacion.qr_es_parte(v_qr) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés revisar este QR.');
  end if;
  return null;
end;
$$;

create or replace function moderacion.qr_es_parte(p_qr public.qr_vendedor) returns boolean
language sql stable set search_path = ''
as $$
  select p_qr.vendedor_id = (select auth.uid())
    or (not moderacion.tiene_nivel('dueno') and moderacion.es_del_equipo(p_qr.vendedor_id))
    or exists (select 1 from public.usuarios u
                where u.id = (select auth.uid())
                  and lower(regexp_replace(btrim(u.nombre_completo), '\s+', ' ', 'g'))
                    = lower(regexp_replace(p_qr.titular_nombre, '\s+', ' ', 'g')))
    or exists (select 1 from public.qr_vendedor q
                where q.vendedor_id = (select auth.uid()) and q.contenido = p_qr.contenido);
$$;

create or replace function public.puede_ver_foto_qr(p_path text) returns boolean
language sql security definer set search_path = '' as $$
  select moderacion.tiene_nivel('pagos') and exists (
    select 1 from moderacion.qr_aperturas a
      join moderacion.qr_fotos f on f.path = a.path
      join public.qr_vendedor q on q.id = f.qr_id
     where a.path = p_path and a.admin_id = (select auth.uid()) and a.vence_en > clock_timestamp()
       and f.descartada_en is null and not moderacion.qr_es_parte(q));
$$;

create or replace function public.verificaciones_admin(p_estado text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.tiene_nivel('pagos') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  if p_estado is null or p_estado not in ('en_revision', 'verificada') then
    return moderacion.error_live('ESTADO_INVALIDO', 'Estado no válido.');
  end if;
  return jsonb_build_object('ok', true, 'verificaciones', coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', t.id, 'usuario_id', t.usuario_id, 'nombre', t.nombre, 'apellido', t.apellido,
        'usuario', t.nombre_usuario, 'enviado_en', t.enviado_en, 'decidido_en', t.decidido_en,
        'es_propia', t.usuario_id = (select auth.uid()))
      order by t.orden)
      from (
        -- Pendientes: la más vieja primero. Verificadas: la más reciente primero.
        select v.id, v.usuario_id, v.nombre, v.apellido, u.nombre_usuario, v.enviado_en, v.decidido_en,
               row_number() over (order by
                 case when v.estado = 'en_revision' then v.enviado_en end asc,
                 v.decidido_en desc, v.id) as orden
          from moderacion.verificaciones v join public.usuarios u on u.id = v.usuario_id
         where v.estado = p_estado
         order by orden
         limit 200
      ) t), '[]'::jsonb));
end;
$$;

create or replace function moderacion.tomar_verificacion_admin(p_usuario_id uuid) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if not moderacion.tiene_nivel('pagos') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés revisar verificaciones.');
  end if;
  perform 1 from public.usuarios where id = p_usuario_id for no key update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Verificación no encontrada.'); end if;
  if p_usuario_id = (select auth.uid()) then
    return moderacion.error_live('ES_PROPIA', 'No podés revisar tu propia verificación.');
  end if;
  if not moderacion.tiene_nivel('dueno') and moderacion.es_del_equipo(p_usuario_id) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés actuar sobre alguien del equipo.');
  end if;
  return null;
end;
$$;

create or replace function public.puede_ver_foto_verificacion(p_path text) returns boolean
language sql security definer set search_path = '' as $$
  select moderacion.tiene_nivel('pagos') and exists (
    select 1 from moderacion.verificacion_aperturas a
      join moderacion.verificacion_fotos f on f.path = a.path
      join moderacion.verificaciones v on v.id = f.verificacion_id
     where a.path = p_path and a.admin_id = (select auth.uid()) and a.vence_en > clock_timestamp()
       and f.descartada_en is null and v.usuario_id <> (select auth.uid())
       and (moderacion.tiene_nivel('dueno') or not moderacion.es_del_equipo(v.usuario_id)));
$$;

alter policy cobros_select on public.cobros
  using ((select auth.uid()) = vendedor_id or (select moderacion.tiene_nivel('pagos')));
alter policy qr_vendedor_select on public.qr_vendedor
  using ((select auth.uid()) = vendedor_id or (select moderacion.tiene_nivel('pagos')));
alter policy entregas_select on public.entregas
  using ((select moderacion.tiene_nivel('pagos')) or exists (
    select 1 from public.ordenes o where o.id = entregas.orden_id and (select auth.uid()) in (o.comprador_id, o.vendedor_id)));
alter policy reclamos_select on public.reclamos
  using ((select moderacion.tiene_nivel('pagos')) or exists (
    select 1 from public.ordenes o where o.id = reclamos.orden_id and (select auth.uid()) in (o.comprador_id, o.vendedor_id)));
alter policy reclamo_agregados_select on public.reclamo_agregados
  using ((select moderacion.tiene_nivel('pagos')) or exists (
    select 1 from public.ordenes o where o.id = reclamo_agregados.orden_id and (select auth.uid()) in (o.comprador_id, o.vendedor_id)));
alter policy resoluciones_select on public.resoluciones
  using ((select moderacion.tiene_nivel('pagos')) or exists (
    select 1 from public.ordenes o where o.id = resoluciones.orden_id and (select auth.uid()) in (o.comprador_id, o.vendedor_id)));
alter policy evidencia_leer on storage.objects
  using (bucket_id = 'evidencia-ordenes' and ((select moderacion.tiene_nivel('pagos')) or exists (
    select 1 from public.ordenes o
     where o.id::text = split_part(name, '/', 2) and (select auth.uid()) in (o.comprador_id, o.vendedor_id))));
alter policy qr_cobro_leer on storage.objects
  using (bucket_id = 'qr-cobro' and (select public.mi_cuenta_remata_habilitada())
    and (split_part(name, '/', 1) = (select auth.uid())::text or (select moderacion.tiene_nivel('pagos'))));

-- Equipo: solo el Dueño. Toman primero el candado de moderación de cuentas (el primero del orden general)
-- y vuelven a comprobar quién llama: con dos Dueños quitándose a la vez, queda uno.
create function public.equipo_admin() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not moderacion.tiene_nivel('dueno') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'equipo', coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', a.usuario_id, 'nombre', u.nombre_completo, 'usuario', u.nombre_usuario, 'niveles', a.niveles,
        'desde', a.creado_en,
        'restringida', exists (select 1 from moderacion.cuentas c where c.usuario_id = a.usuario_id))
      order by a.creado_en, a.usuario_id)
      from moderacion.administradores a left join public.usuarios u on u.id = a.usuario_id
  ), '[]'::jsonb));
end;
$$;

create function public.buscar_para_equipo(p_usuario text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_usuario text := lower(regexp_replace(moderacion.limpiar_texto(p_usuario), '^@', ''));
begin
  if not moderacion.tiene_nivel('dueno') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'usuarios', coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', t.id, 'nombre', t.nombre_completo, 'usuario', t.nombre_usuario,
        'en_equipo', exists (select 1 from moderacion.administradores a where a.usuario_id = t.id))
      order by t.nombre_usuario)
      from (
        select u.id, u.nombre_completo, u.nombre_usuario from public.usuarios u
         where char_length(v_usuario) >= 2 and starts_with(u.nombre_usuario, v_usuario)
         order by u.nombre_usuario
         limit 5
      ) t
  ), '[]'::jsonb));
end;
$$;

create function public.guardar_en_equipo(p_usuario_id uuid, p_niveles text[], p_motivo text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_motivo text := moderacion.limpiar_texto(p_motivo);
  v_niveles text[] := case when p_niveles = array['pagos', 'moderador'] then array['moderador', 'pagos'] else p_niveles end;
  v_antes text[];
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if not moderacion.tiene_nivel('dueno') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés hacer esto.');
  end if;
  if not exists (select 1 from public.usuarios where id = p_usuario_id) then
    return moderacion.error_live('NO_ENCONTRADA', 'Cuenta no encontrada.');
  end if;
  if exists (select 1 from moderacion.cuentas where usuario_id = p_usuario_id) then
    return moderacion.error_live('CUENTA_RESTRINGIDA', 'La cuenta está suspendida.');
  end if;
  if v_niveles is null
     or not (v_niveles in (array['dueno'], array['moderador'], array['pagos'], array['moderador', 'pagos'])) then
    return moderacion.error_live('NIVELES_INVALIDOS', 'Elegí Dueño, o Moderador y Pagos y soporte.');
  end if;
  if char_length(v_motivo) not between 1 and 500 then
    return moderacion.error_live('MOTIVO_INVALIDO', 'Escribí un motivo de hasta 500 caracteres.');
  end if;
  select niveles into v_antes from moderacion.administradores where usuario_id = p_usuario_id;
  if v_antes = v_niveles then return jsonb_build_object('ok', true); end if;
  if v_niveles <> array['dueno'] and not exists (
    select 1 from moderacion.administradores a
     where a.usuario_id <> p_usuario_id and a.niveles = array['dueno']
       and not exists (select 1 from moderacion.cuentas c where c.usuario_id = a.usuario_id)
  ) then
    return moderacion.error_live('ULTIMO_DUENO', 'Tiene que quedar al menos un Dueño.');
  end if;

  insert into moderacion.administradores (usuario_id, niveles) values (p_usuario_id, v_niveles)
  on conflict (usuario_id) do update set niveles = excluded.niveles;
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), p_usuario_id, 'equipo',
    case when v_antes is null then 'equipo_sumado' else 'equipo_cambiado' end, v_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

create function public.quitar_del_equipo(p_usuario_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_motivo text := moderacion.limpiar_texto(p_motivo);
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if not moderacion.tiene_nivel('dueno') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés hacer esto.');
  end if;
  if not exists (select 1 from moderacion.administradores where usuario_id = p_usuario_id) then
    return moderacion.error_live('NO_ENCONTRADA', 'Esa cuenta no está en el equipo.');
  end if;
  if char_length(v_motivo) not between 1 and 500 then
    return moderacion.error_live('MOTIVO_INVALIDO', 'Escribí un motivo de hasta 500 caracteres.');
  end if;
  if not exists (
    select 1 from moderacion.administradores a
     where a.usuario_id <> p_usuario_id and a.niveles = array['dueno']
       and not exists (select 1 from moderacion.cuentas c where c.usuario_id = a.usuario_id)
  ) then
    return moderacion.error_live('ULTIMO_DUENO', 'Tiene que quedar al menos un Dueño.');
  end if;

  delete from moderacion.administradores where usuario_id = p_usuario_id;
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), p_usuario_id, 'equipo', 'equipo_quitado', v_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.equipo_admin(), public.buscar_para_equipo(text),
  public.guardar_en_equipo(uuid, text[], text), public.quitar_del_equipo(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.equipo_admin(), public.buscar_para_equipo(text),
  public.guardar_en_equipo(uuid, text[], text), public.quitar_del_equipo(uuid, text) to authenticated;

-- Con pujas, el vendedor no cambia por fuera lo publicado (el incremento vive en subastas, que no admite cambios directos). Las funciones SECURITY DEFINER y
-- service_role quedan igual: el WHEN mira el rol que hace el UPDATE.
create function moderacion.proteger_producto_con_pujas() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Una puja en curso tiene la subasta bloqueada: se rechaza sin esperar (esperar, con el producto
  -- ya bloqueado, cruzaría el orden subasta → producto). Mientras dure este cambio, la puja espera.
  perform 1 from public.subastas where producto_id = old.id for share nowait;
  if exists (select 1 from public.subastas where producto_id = old.id and total_pujas > 0)
     or exists (select 1 from public.pujas p join public.subastas s on s.id = p.subasta_id
                 where s.producto_id = old.id) then
    raise exception using errcode = '42501', message = 'Con pujas ya no se puede cambiar lo publicado.';
  end if;
  return new;
end;
$$;
revoke all on function moderacion.proteger_producto_con_pujas() from public, anon, authenticated, service_role;

create trigger zz_proteger_producto_con_pujas
before update on public.productos
for each row
when (current_user in ('authenticated', 'anon')
  and (old.titulo, old.descripcion, old.condicion, old.categoria_id, old.subcategoria_id, old.precio_base, old.moneda)
      is distinct from (new.titulo, new.descripcion, new.condicion, new.categoria_id, new.subcategoria_id, new.precio_base, new.moneda))
execute function moderacion.proteger_producto_con_pujas();
