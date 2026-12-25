-- El vendedor suma a alguien por su nombre de usuario, sin mandarle un enlace.
-- La invitación es la misma dirigida que ya usa «Volver a sumar»: la persona la acepta desde Remata.
create function public.invitar_moderador_por_usuario_live(
  p_live_id uuid, p_nombre_usuario text, p_chat boolean, p_productos boolean, p_vendido boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  -- Invitar a cualquier persona de Remata pide lo mismo que salir en vivo: celular verificado.
  v_error jsonb := moderacion.bloqueo_live(true);
  v_estado public.estado_live;
  v_usuario uuid;
begin
  if v_error is not null then return v_error; end if;
  select estado into v_estado from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;

  -- Una cuenta suspendida responde igual que una que no existe.
  select u.id into v_usuario from public.usuarios u
   where u.nombre_usuario = ltrim(lower(btrim(p_nombre_usuario)), '@')
     and not exists (select from moderacion.cuentas c where c.usuario_id = u.id and c.estado in ('en_revision', 'baneada'));
  if not found then
    return moderacion.error_live('USUARIO_NO_ENCONTRADO', 'No encontramos a nadie con ese nombre de usuario.');
  end if;
  if v_usuario = auth.uid() then
    return moderacion.error_live('MODERADOR_ES_VENDEDOR', 'Ya sos el vendedor de este live.');
  end if;
  if exists (select from public.live_moderadores where live_id = p_live_id and usuario_id = v_usuario and quitado_en is null) then
    return moderacion.error_live('MODERADOR_YA_ACTIVO', 'Esta persona ya ayuda en este live.');
  end if;
  -- Quien dijo que no a este live no vuelve a recibir la misma invitación; le queda el enlace si cambia de idea.
  if exists (select from public.live_invitaciones where live_id = p_live_id and destinatario_id = v_usuario and estado = 'rechazada') then
    return moderacion.error_live('MODERADOR_RECHAZO', 'Esta persona rechazó la invitación. Si cambió de idea, mandale un enlace.');
  end if;
  return moderacion.insertar_invitacion_live(p_live_id, v_usuario, p_chat, p_productos, p_vendido, null);
end;
$$;

-- Misma lectura de antes, más los lives donde la persona ya ayuda: así vuelve a entrar sin enlace.
create or replace function public.listar_mis_invitaciones_live() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_invitaciones jsonb;
  v_ayudando jsonb;
begin
  if not public.mi_cuenta_remata_habilitada() then
    if auth.uid() is null then return moderacion.error_live('SIN_SESION', 'Necesitás iniciar sesión.'); end if;
    return moderacion.error_live('CUENTA_RESTRINGIDA', 'Tu cuenta está suspendida.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('invitacion_id', i.id, 'live_id', l.id,
    'vendedor_nombre', moderacion.nombre_corto(l.vendedor_id), 'live_titulo', l.titulo, 'live_estado', l.estado,
    'puede_chat', i.puede_chat, 'puede_productos', i.puede_productos, 'puede_vendido', i.puede_vendido)
    order by i.created_at desc, i.id), '[]'::jsonb)
  into v_invitaciones from public.live_invitaciones i join public.lives l on l.id = i.live_id
  where i.destinatario_id = auth.uid() and i.estado = 'pendiente' and l.estado <> 'finalizado';
  select coalesce(jsonb_agg(jsonb_build_object('live_id', l.id,
    'vendedor_nombre', moderacion.nombre_corto(l.vendedor_id), 'live_titulo', l.titulo, 'live_estado', l.estado,
    'puede_chat', m.puede_chat, 'puede_productos', m.puede_productos, 'puede_vendido', m.puede_vendido)
    order by m.alta_en desc, m.id), '[]'::jsonb)
  into v_ayudando from public.live_moderadores m join public.lives l on l.id = m.live_id
  where m.usuario_id = auth.uid() and m.quitado_en is null and l.estado <> 'finalizado';
  return jsonb_build_object('ok', true, 'invitaciones', v_invitaciones, 'ayudando', v_ayudando);
end;
$$;

revoke all on function public.invitar_moderador_por_usuario_live(uuid,text,boolean,boolean,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.invitar_moderador_por_usuario_live(uuid,text,boolean,boolean,boolean) to authenticated, service_role;
