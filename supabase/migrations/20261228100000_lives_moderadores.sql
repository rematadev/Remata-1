-- La fila del live es el punto de serialización de permisos. Orden: moderación de
-- cuentas, candados de carga/subasta/reserva si aplican, live, y por último sus filas hijas.
create table public.live_moderadores (
  -- Realtime puede emitir la clave de un DELETE sin filtrar por RLS: la clave no identifica a la persona ni al live.
  id uuid primary key default extensions.gen_random_uuid(),
  live_id uuid not null references public.lives(id) on delete cascade,
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  puede_chat boolean not null,
  puede_productos boolean not null,
  puede_vendido boolean not null,
  alta_en timestamptz not null default clock_timestamp(),
  quitado_en timestamptz,
  unique (live_id, usuario_id),
  check (puede_chat or puede_productos or puede_vendido)
);
create index live_moderadores_usuario_idx on public.live_moderadores (usuario_id, live_id);

create type public.estado_invitacion_live as enum ('pendiente', 'aceptada', 'anulada', 'rechazada', 'caducada');
create table public.live_invitaciones (
  id uuid primary key default extensions.gen_random_uuid(),
  live_id uuid not null references public.lives(id) on delete cascade,
  destinatario_id uuid references public.usuarios(id) on delete cascade,
  token text unique check (token ~ '^[0-9a-f]{32}$'),
  nota text check (char_length(nota) <= 60),
  puede_chat boolean not null,
  puede_productos boolean not null,
  puede_vendido boolean not null,
  estado public.estado_invitacion_live not null default 'pendiente',
  created_at timestamptz not null default clock_timestamp(),
  resuelta_en timestamptz,
  check ((token is null) <> (destinatario_id is null)),
  check (puede_chat or puede_productos or puede_vendido),
  check ((estado = 'pendiente') = (resuelta_en is null))
);
create index live_invitaciones_live_idx on public.live_invitaciones (live_id, created_at);
create unique index live_invitaciones_dirigida_pendiente_idx on public.live_invitaciones (destinatario_id, live_id)
  where destinatario_id is not null and estado = 'pendiente';

create table public.live_actividad (
  id uuid primary key default extensions.gen_random_uuid(),
  live_id uuid not null references public.lives(id) on delete cascade,
  actor_id uuid not null,
  accion text not null,
  live_producto_id uuid,
  producto_id uuid,
  mensaje_id uuid,
  moderador_id uuid,
  invitacion_id uuid,
  created_at timestamptz not null default clock_timestamp()
);
create index live_actividad_live_idx on public.live_actividad (live_id, created_at desc);

alter table public.live_moderadores enable row level security;
alter table public.live_invitaciones enable row level security;
alter table public.live_actividad enable row level security;
revoke all on public.live_moderadores, public.live_invitaciones, public.live_actividad
  from public, anon, authenticated, service_role;
grant select on public.live_moderadores, public.live_invitaciones, public.live_actividad to authenticated;

-- Estas funciones de políticas se ejecutan por referencia desde RLS. El esquema no es público.
create function moderacion.es_dueno_live(p_live_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.mi_cuenta_remata_habilitada() and exists (
    select from public.lives l where l.id = p_live_id and l.vendedor_id = (select auth.uid())
  );
$$;

-- En una mutación se vuelve a comprobar después de bloquear el live, en una sentencia separada.
-- El candado se retiene hasta el commit; quien cambie permisos, acepte o quite usa el mismo live.
create function moderacion.permiso_live(p_live_id uuid, p_permiso text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.mi_cuenta_remata_habilitada() and exists (
    select from public.live_moderadores m join public.lives l on l.id = m.live_id
     where m.live_id = p_live_id and m.usuario_id = (select auth.uid()) and m.quitado_en is null
       and l.estado in ('preparando', 'en_vivo')
       and case p_permiso when 'chat' then m.puede_chat when 'productos' then m.puede_productos
            when 'vendido' then m.puede_vendido when 'cualquiera' then true else false end
  );
$$;
revoke all on function moderacion.es_dueno_live(uuid), moderacion.permiso_live(uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function moderacion.es_dueno_live(uuid), moderacion.permiso_live(uuid,text) to authenticated;

-- La persona conserva acceso a su propia fila incluso removida: la baja se publica como UPDATE.
create policy live_moderadores_select on public.live_moderadores for select to authenticated
  using (usuario_id = (select auth.uid()) or moderacion.es_dueno_live(live_id));
create policy live_invitaciones_select on public.live_invitaciones for select to authenticated
  using (moderacion.es_dueno_live(live_id));
create policy live_actividad_select on public.live_actividad for select to authenticated
  using (moderacion.es_dueno_live(live_id));

-- No amplía la lectura del catálogo principal ni de las reservas.
create policy live_preparando_moderadores on public.lives for select to authenticated
  using (estado = 'preparando' and moderacion.permiso_live(id, 'cualquiera'));
alter policy live_productos_select on public.live_productos using (
  quitado_en is null and exists (select from public.lives l where l.id = live_id
    and (l.estado <> 'preparando' or l.vendedor_id = (select auth.uid())))
);
create policy live_productos_moderadores on public.live_productos for select to authenticated
  using (quitado_en is null and moderacion.permiso_live(live_id, 'productos'));

alter table public.live_mensajes add column es_moderador boolean not null default false;
grant select (es_moderador) on public.live_mensajes to anon, authenticated;

create function moderacion.registrar_actividad_live(
  p_live_id uuid, p_accion text, p_live_producto_id uuid default null, p_mensaje_id uuid default null,
  p_moderador_id uuid default null, p_invitacion_id uuid default null
) returns void language sql set search_path = '' as $$
  insert into public.live_actividad(live_id, actor_id, accion, live_producto_id, producto_id, mensaje_id, moderador_id, invitacion_id)
  values (p_live_id, (select auth.uid()), p_accion, p_live_producto_id,
    (select producto_id from public.live_productos where id = p_live_producto_id and live_id = p_live_id),
    p_mensaje_id, p_moderador_id, p_invitacion_id);
$$;

-- También caduca cuando la moderación de cuentas cierra el live, no solo con finalizar_live().
create function moderacion.caducar_invitaciones_live() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.live_invitaciones set estado = 'caducada', resuelta_en = clock_timestamp()
   where live_id = new.id and estado = 'pendiente';
  return null;
end;
$$;
create trigger caducar_invitaciones_live after update of estado on public.lives
for each row when (new.estado = 'finalizado' and old.estado <> 'finalizado')
execute function moderacion.caducar_invitaciones_live();

create function moderacion.error_permisos_live() returns jsonb
language sql immutable set search_path = '' as $$
  select moderacion.error_live('PERMISOS_REQUERIDOS', 'Elegí al menos un permiso.');
$$;

create function moderacion.error_invitacion_live(p_estado public.estado_invitacion_live) returns jsonb
language sql immutable set search_path = '' as $$
  select case p_estado
    when 'pendiente' then null
    when 'aceptada' then moderacion.error_live('INVITACION_USADA', 'Esta invitación ya se usó.')
    when 'anulada' then moderacion.error_live('INVITACION_ANULADA', 'Esta invitación fue anulada.')
    when 'rechazada' then moderacion.error_live('INVITACION_RECHAZADA', 'Esta invitación fue rechazada.')
    when 'caducada' then moderacion.error_live('INVITACION_CADUCADA', 'La invitación ya no sirve porque el live terminó.')
    else moderacion.error_live('INVITACION_NO_ENCONTRADA', 'Invitación no encontrada.')
  end;
$$;

create function moderacion.insertar_invitacion_live(
  p_live_id uuid, p_destinatario_id uuid, p_chat boolean, p_productos boolean, p_vendido boolean, p_nota text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_token text;
begin
  if p_chat is null or p_productos is null or p_vendido is null or not (p_chat or p_productos or p_vendido) then
    return moderacion.error_permisos_live();
  end if;
  if char_length(p_nota) > 60 then
    return moderacion.error_live('NOTA_INVALIDA', 'La nota puede tener hasta 60 caracteres.');
  end if;
  if p_destinatario_id is null then
    v_token := encode(extensions.gen_random_bytes(16), 'hex');
  end if;
  insert into public.live_invitaciones (live_id, destinatario_id, token, nota, puede_chat, puede_productos, puede_vendido)
  values (p_live_id, p_destinatario_id, v_token, nullif(btrim(p_nota), ''), p_chat, p_productos, p_vendido)
  on conflict (destinatario_id, live_id) where destinatario_id is not null and estado = 'pendiente' do nothing
  returning id into v_id;
  if not found then
    return moderacion.error_live('INVITACION_YA_PENDIENTE', 'Esta persona ya tiene una invitación pendiente.');
  end if;
  perform moderacion.registrar_actividad_live(p_live_id, 'invitacion_creada',
    p_moderador_id => p_destinatario_id, p_invitacion_id => v_id);
  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'invitacion_id', v_id, 'token', v_token));
end;
$$;

create function moderacion.exmoderadores_live(p_live_id uuid, p_vendedor_id uuid)
returns setof public.live_moderadores language sql stable set search_path = '' as $$
  select distinct on (m.usuario_id) m.*
    from public.live_moderadores m join public.lives l on l.id = m.live_id
   where l.vendedor_id = p_vendedor_id and l.id <> p_live_id and l.estado = 'finalizado'
   order by m.usuario_id, coalesce(l.finalizado_en, l.iniciado_en, l.created_at) desc, m.alta_en desc, l.id;
$$;

create function public.crear_invitacion_live(
  p_live_id uuid, p_chat boolean, p_productos boolean, p_vendido boolean default false, p_nota text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_estado public.estado_live;
begin
  if v_error is not null then return v_error; end if;
  select estado into v_estado from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;
  return moderacion.insertar_invitacion_live(p_live_id, null, p_chat, p_productos, p_vendido, p_nota);
end;
$$;

create function public.volver_a_sumar_moderador_live(
  p_live_id uuid, p_usuario_id uuid, p_chat boolean default null, p_productos boolean default null,
  p_vendido boolean default null, p_nota text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_estado public.estado_live;
  v_previo public.live_moderadores%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select estado into v_estado from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;
  select * into v_previo from moderacion.exmoderadores_live(p_live_id, auth.uid()) where usuario_id = p_usuario_id;
  if not found then
    return moderacion.error_live('MODERADOR_SIN_HISTORIAL', 'Esta persona todavía no te ayudó en otro live.');
  end if;
  if exists (select from public.live_moderadores where live_id = p_live_id and usuario_id = p_usuario_id and quitado_en is null) then
    return moderacion.error_live('MODERADOR_YA_ACTIVO', 'Esta persona ya ayuda en este live.');
  end if;
  -- Solo la copia automática excluye vendido; una elección explícita sustituye al conjunto anterior.
  if p_chat is null and p_productos is null and p_vendido is null then
    p_chat := v_previo.puede_chat;
    p_productos := v_previo.puede_productos;
  end if;
  return moderacion.insertar_invitacion_live(p_live_id, p_usuario_id,
    coalesce(p_chat, false), coalesce(p_productos, false), coalesce(p_vendido, false), p_nota);
end;
$$;

create function public.listar_exmoderadores_live(p_live_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_personas jsonb;
begin
  if not public.mi_cuenta_remata_habilitada() then
    if auth.uid() is null then return moderacion.error_live('SIN_SESION', 'Necesitás iniciar sesión.'); end if;
    return moderacion.error_live('CUENTA_RESTRINGIDA', 'Tu cuenta está suspendida.');
  end if;
  if not moderacion.es_dueno_live(p_live_id) then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('usuario_id', m.usuario_id, 'nombre', moderacion.nombre_corto(m.usuario_id),
    'ultimo_live_id', m.live_id, 'puede_chat', m.puede_chat, 'puede_productos', m.puede_productos, 'puede_vendido', m.puede_vendido)
    order by m.alta_en desc, m.usuario_id), '[]'::jsonb)
  into v_personas from moderacion.exmoderadores_live(p_live_id, auth.uid()) m;
  return jsonb_build_object('ok', true, 'personas', v_personas);
end;
$$;

-- Localiza el live sin candado de invitación y recién después bloquea el live. El llamante
-- relee la invitación bajo ese candado, incluso si mientras esperaba cambió el estado.
create function moderacion.tomar_live_invitacion(p_id uuid, p_token text, p_como text)
returns setof public.lives language sql set search_path = '' as $$
  select l.* from public.lives l join public.live_invitaciones i on i.live_id = l.id
   where ((p_token is not null and i.token = p_token) or (p_id is not null and i.id = p_id))
     and case p_como when 'vendedor' then l.vendedor_id = (select auth.uid())
       when 'destinatario' then i.destinatario_id = (select auth.uid())
       when 'enlace' then i.token is not null else false end
   for no key update of l;
$$;

create function public.anular_invitacion_live(p_invitacion_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_inv public.live_invitaciones%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.tomar_live_invitacion(p_invitacion_id, null, 'vendedor');
  if not found then return moderacion.error_invitacion_live(null); end if;
  select * into v_inv from public.live_invitaciones where id = p_invitacion_id;
  if v_inv.estado <> 'pendiente' then return moderacion.error_invitacion_live(v_inv.estado); end if;
  update public.live_invitaciones set estado = 'anulada', resuelta_en = clock_timestamp() where id = v_inv.id;
  perform moderacion.registrar_actividad_live(v_live.id, 'invitacion_anulada',
    p_moderador_id => v_inv.destinatario_id, p_invitacion_id => v_inv.id);
  return jsonb_build_object('ok', true);
end;
$$;

create function public.cambiar_permisos_invitacion_live(
  p_invitacion_id uuid, p_chat boolean, p_productos boolean, p_vendido boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_inv public.live_invitaciones%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.tomar_live_invitacion(p_invitacion_id, null, 'vendedor');
  if not found then return moderacion.error_invitacion_live(null); end if;
  select * into v_inv from public.live_invitaciones where id = p_invitacion_id and destinatario_id is not null;
  if not found then return moderacion.error_invitacion_live(null); end if;
  if v_inv.estado <> 'pendiente' then return moderacion.error_invitacion_live(v_inv.estado); end if;
  if p_chat is null or p_productos is null or p_vendido is null or not (p_chat or p_productos or p_vendido) then
    return moderacion.error_permisos_live();
  end if;
  update public.live_invitaciones set puede_chat = p_chat, puede_productos = p_productos, puede_vendido = p_vendido
   where id = v_inv.id and (puede_chat, puede_productos, puede_vendido) is distinct from (p_chat, p_productos, p_vendido);
  if found then
    perform moderacion.registrar_actividad_live(v_live.id, 'invitacion_permisos',
      p_moderador_id => v_inv.destinatario_id, p_invitacion_id => v_inv.id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.cambiar_permisos_moderador_live(
  p_live_id uuid, p_usuario_id uuid, p_chat boolean, p_productos boolean, p_vendido boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_estado public.estado_live;
begin
  if v_error is not null then return v_error; end if;
  select estado into v_estado from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;
  if p_chat is null or p_productos is null or p_vendido is null or not (p_chat or p_productos or p_vendido) then
    return moderacion.error_permisos_live();
  end if;
  if not exists (select from public.live_moderadores where live_id = p_live_id and usuario_id = p_usuario_id and quitado_en is null) then
    return moderacion.error_live('MODERADOR_NO_ENCONTRADO', 'Moderador no encontrado.');
  end if;
  update public.live_moderadores set puede_chat = p_chat, puede_productos = p_productos, puede_vendido = p_vendido
   where live_id = p_live_id and usuario_id = p_usuario_id
     and (puede_chat, puede_productos, puede_vendido) is distinct from (p_chat, p_productos, p_vendido);
  if found then perform moderacion.registrar_actividad_live(p_live_id, 'moderador_permisos', p_moderador_id => p_usuario_id); end if;
  return jsonb_build_object('ok', true);
end;
$$;

create function moderacion.dar_de_baja_moderador_live(p_live_id uuid, p_usuario_id uuid, p_accion text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  update public.live_moderadores set quitado_en = clock_timestamp()
   where live_id = p_live_id and usuario_id = p_usuario_id and quitado_en is null;
  if not found then return moderacion.error_live('MODERADOR_NO_ENCONTRADO', 'Moderador no encontrado.'); end if;
  perform moderacion.registrar_actividad_live(p_live_id, p_accion, p_moderador_id => p_usuario_id);
  return jsonb_build_object('ok', true);
end;
$$;

create function public.quitar_moderador_live(p_live_id uuid, p_usuario_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
begin
  if v_error is not null then return v_error; end if;
  perform 1 from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  return moderacion.dar_de_baja_moderador_live(p_live_id, p_usuario_id, 'moderador_baja');
end;
$$;

create function public.salir_como_moderador_live(p_live_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
begin
  if v_error is not null then return v_error; end if;
  perform 1 from public.lives where id = p_live_id and moderacion.permiso_live(id, 'cualquiera') for no key update;
  if not found or not moderacion.permiso_live(p_live_id, 'cualquiera') then
    return moderacion.error_live('MODERADOR_NO_ENCONTRADO', 'Moderador no encontrado.');
  end if;
  return moderacion.dar_de_baja_moderador_live(p_live_id, auth.uid(), 'moderador_salida');
end;
$$;

create function public.ver_invitacion_live(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('ok', true, 'vendedor_nombre', moderacion.nombre_corto(l.vendedor_id),
      'live_titulo', l.titulo, 'live_estado', l.estado, 'estado', i.estado,
      'puede_chat', i.puede_chat, 'puede_productos', i.puede_productos, 'puede_vendido', i.puede_vendido)
      from public.live_invitaciones i join public.lives l on l.id = i.live_id
     where i.token = p_token and p_token ~ '^[0-9a-f]{32}$'
  ), moderacion.error_invitacion_live(null));
$$;

create function public.listar_mis_invitaciones_live() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_invitaciones jsonb;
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
  return jsonb_build_object('ok', true, 'invitaciones', v_invitaciones);
end;
$$;

create function public.aceptar_invitacion_live(p_token text default null, p_invitacion_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_usuario uuid := auth.uid();
  v_live public.lives%rowtype;
  v_inv public.live_invitaciones%rowtype;
  v_prev public.live_moderadores%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if (p_token is null) = (p_invitacion_id is null) or (p_token is not null and p_token !~ '^[0-9a-f]{32}$') then
    return moderacion.error_invitacion_live(null);
  end if;
  select * into v_live from moderacion.tomar_live_invitacion(p_invitacion_id, p_token,
    case when p_token is null then 'destinatario' else 'enlace' end);
  if not found then return moderacion.error_invitacion_live(null); end if;
  select * into v_inv from public.live_invitaciones where token = p_token or id = p_invitacion_id;
  if v_inv.estado <> 'pendiente' then return moderacion.error_invitacion_live(v_inv.estado); end if;
  if v_live.vendedor_id = v_usuario then
    return moderacion.error_live('MODERADOR_ES_VENDEDOR', 'Ya sos el vendedor de este live.');
  end if;
  select * into v_prev from public.live_moderadores where live_id = v_live.id and usuario_id = v_usuario;
  if found then
    if v_prev.quitado_en is null then
      return moderacion.error_live('MODERADOR_YA_ACTIVO', 'Esta persona ya ayuda en este live.');
    elsif v_inv.created_at <= v_prev.quitado_en then
      return moderacion.error_live('INVITACION_ANTERIOR_A_BAJA', 'Necesitás una invitación nueva para volver a ayudar.');
    end if;
  end if;
  -- Reservar toma FOR SHARE del mismo live antes de comprobar el permiso e insertar la reserva.
  if exists (select from public.live_reservas where live_id = v_live.id and comprador_id = v_usuario and estado = 'abierta') then
    return moderacion.error_live('MODERADOR_CON_RESERVA', 'No podés ayudar mientras tenés una reserva abierta en este live.');
  end if;
  insert into public.live_moderadores(live_id, usuario_id, puede_chat, puede_productos, puede_vendido)
  values (v_live.id, v_usuario, v_inv.puede_chat, v_inv.puede_productos, v_inv.puede_vendido)
  on conflict (live_id, usuario_id) do update set puede_chat = excluded.puede_chat, puede_productos = excluded.puede_productos,
    puede_vendido = excluded.puede_vendido, alta_en = excluded.alta_en, quitado_en = null;
  update public.live_invitaciones set estado = 'aceptada', resuelta_en = clock_timestamp() where id = v_inv.id;
  update public.live_invitaciones set estado = 'anulada', resuelta_en = clock_timestamp()
   where live_id = v_live.id and destinatario_id = v_usuario and estado = 'pendiente';
  perform moderacion.registrar_actividad_live(v_live.id, 'moderador_alta',
    p_moderador_id => v_usuario, p_invitacion_id => v_inv.id);
  return jsonb_build_object('ok', true, 'live_id', v_live.id);
end;
$$;

create function public.rechazar_invitacion_live(p_invitacion_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_estado public.estado_invitacion_live;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.tomar_live_invitacion(p_invitacion_id, null, 'destinatario');
  if not found then return moderacion.error_invitacion_live(null); end if;
  select estado into v_estado from public.live_invitaciones where id = p_invitacion_id;
  if v_estado <> 'pendiente' then return moderacion.error_invitacion_live(v_estado); end if;
  update public.live_invitaciones set estado = 'rechazada', resuelta_en = clock_timestamp() where id = p_invitacion_id;
  perform moderacion.registrar_actividad_live(v_live.id, 'invitacion_rechazada',
    p_moderador_id => auth.uid(), p_invitacion_id => p_invitacion_id);
  return jsonb_build_object('ok', true);
end;
$$;

create function public.listar_catalogo_moderacion_live(p_live_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
    and not exists (select from public.live_productos lp where lp.live_id = l.id and lp.producto_id = p.id and lp.quitado_en is null);
  return jsonb_build_object('ok', true, 'productos', v_productos);
end;
$$;

create function public.listar_productos_moderacion_live(p_live_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
  select coalesce(jsonb_agg(jsonb_build_object('live_producto_id', lp.id, 'producto_id', p.id, 'titulo', p.titulo,
    'descripcion', p.descripcion, 'fotos', p.fotos, 'condicion', p.condicion, 'precio', lp.precio,
    'moneda', lp.moneda, 'estado', lp.estado, 'orden', lp.orden, 'salio_en', lp.salio_en) order by lp.orden, lp.id), '[]'::jsonb)
  into v_productos from public.live_productos lp join public.productos p on p.id = lp.producto_id
   where lp.live_id = p_live_id and lp.quitado_en is null;
  return jsonb_build_object('ok', true, 'productos', v_productos);
end;
$$;

-- El llamante ya tomó moderación. No confundir el filtro previo con la autorización: solo
-- sirve para no bloquear el live por una llamada ajena. La comprobación posterior es decisiva.
create function moderacion.tomar_live_productos(p_live_id uuid) returns setof public.lives
language plpgsql set search_path = '' as $$
declare
  v_live public.lives%rowtype;
begin
  select * into v_live from public.lives where id = p_live_id
    and (vendedor_id = auth.uid() or moderacion.permiso_live(id, 'productos')) for no key update;
  if found and (v_live.vendedor_id = auth.uid() or moderacion.permiso_live(v_live.id, 'productos')) then
    return next v_live;
  end if;
end;
$$;

create or replace function moderacion.live_de_producto_propio(p_live_producto_id uuid) returns setof public.lives
language sql set search_path = '' as $$
  select l.* from public.live_productos lp
    cross join lateral moderacion.tomar_live_productos(lp.live_id) l where lp.id = p_live_producto_id;
$$;

revoke all on function moderacion.registrar_actividad_live(uuid,text,uuid,uuid,uuid,uuid),
  moderacion.caducar_invitaciones_live(), moderacion.error_permisos_live(),
  moderacion.error_invitacion_live(public.estado_invitacion_live),
  moderacion.insertar_invitacion_live(uuid,uuid,boolean,boolean,boolean,text), moderacion.exmoderadores_live(uuid,uuid),
  moderacion.tomar_live_invitacion(uuid,text,text), moderacion.dar_de_baja_moderador_live(uuid,uuid,text),
  moderacion.tomar_live_productos(uuid) from public, anon, authenticated, service_role;

revoke all on function public.crear_invitacion_live(uuid,boolean,boolean,boolean,text),
  public.volver_a_sumar_moderador_live(uuid,uuid,boolean,boolean,boolean,text), public.listar_exmoderadores_live(uuid),
  public.anular_invitacion_live(uuid), public.cambiar_permisos_invitacion_live(uuid,boolean,boolean,boolean),
  public.cambiar_permisos_moderador_live(uuid,uuid,boolean,boolean,boolean), public.quitar_moderador_live(uuid,uuid),
  public.salir_como_moderador_live(uuid), public.ver_invitacion_live(text), public.listar_mis_invitaciones_live(),
  public.aceptar_invitacion_live(text,uuid), public.rechazar_invitacion_live(uuid),
  public.listar_catalogo_moderacion_live(uuid), public.listar_productos_moderacion_live(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.crear_invitacion_live(uuid,boolean,boolean,boolean,text),
  public.volver_a_sumar_moderador_live(uuid,uuid,boolean,boolean,boolean,text), public.listar_exmoderadores_live(uuid),
  public.anular_invitacion_live(uuid), public.cambiar_permisos_invitacion_live(uuid,boolean,boolean,boolean),
  public.cambiar_permisos_moderador_live(uuid,uuid,boolean,boolean,boolean), public.quitar_moderador_live(uuid,uuid),
  public.salir_como_moderador_live(uuid), public.listar_mis_invitaciones_live(),
  public.aceptar_invitacion_live(text,uuid), public.rechazar_invitacion_live(uuid),
  public.listar_catalogo_moderacion_live(uuid), public.listar_productos_moderacion_live(uuid) to authenticated, service_role;
grant execute on function public.ver_invitacion_live(text) to anon, authenticated, service_role;

alter publication supabase_realtime add table public.live_moderadores, public.live_invitaciones;

create or replace function public.iniciar_live(p_live_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_live public.lives%rowtype;
  v_primero uuid;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado <> 'preparando' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya se inició o finalizó.');
  end if;
  v_primero := moderacion.siguiente_producto_live(p_live_id, null, false);
  perform moderacion.marcar_salida_live(v_primero);
  update public.lives set estado = 'en_vivo', iniciado_en = clock_timestamp(), producto_mostrado_id = v_primero
   where id = p_live_id;
  if v_primero is not null then
    perform moderacion.registrar_actividad_live(p_live_id, 'producto_mostrado', v_primero);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.mostrar_producto_live(p_live_id uuid, p_live_producto_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_item public.live_productos%rowtype;
  v_estado_producto public.estado_producto;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  if p_live_producto_id is not distinct from v_live.producto_mostrado_id then
    return jsonb_build_object('ok', true);
  end if;
  if p_live_producto_id is not null then
    select * into v_item from public.live_productos where id = p_live_producto_id and live_id = p_live_id for update;
    if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
    if v_item.quitado_en is not null then return moderacion.error_producto_quitado_live(); end if;
    select estado into v_estado_producto from public.productos where id = v_item.producto_id for share;
    if v_item.estado = 'vendido' or v_estado_producto in ('vendido', 'vendido_externamente') then
      return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
    end if;
    if v_item.estado = 'reservado' or v_estado_producto = 'reservado' then
      return moderacion.error_live('PRODUCTO_RESERVADO', 'No podés mostrar un producto reservado.');
    end if;
    if v_live.estado = 'en_vivo' then perform moderacion.marcar_salida_live(p_live_producto_id); end if;
  end if;
  update public.lives set producto_mostrado_id = p_live_producto_id where id = p_live_id;
  perform moderacion.registrar_actividad_live(p_live_id,
    case when p_live_producto_id is null then 'producto_ocultado' else 'producto_mostrado' end,
    coalesce(p_live_producto_id, v_live.producto_mostrado_id));
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.pasar_siguiente_live(p_live_id uuid, p_desde uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_siguiente uuid;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for no key update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado <> 'en_vivo' then return moderacion.error_live('LIVE_NO_ACTIVO', 'El live no está al aire.'); end if;

  if p_desde is distinct from v_live.producto_mostrado_id then
    return jsonb_build_object('ok', true, 'live_producto_id', v_live.producto_mostrado_id);
  end if;
  v_siguiente := moderacion.siguiente_producto_live(p_live_id, v_live.producto_mostrado_id, true);
  perform moderacion.marcar_salida_live(v_siguiente);
  if v_siguiente is distinct from v_live.producto_mostrado_id then
    update public.lives set producto_mostrado_id = v_siguiente where id = p_live_id;
    perform moderacion.registrar_actividad_live(p_live_id,
      case when v_siguiente is null then 'producto_ocultado' else 'producto_mostrado' end,
      coalesce(v_siguiente, v_live.producto_mostrado_id));
  end if;
  return jsonb_build_object('ok', true, 'live_producto_id', v_siguiente);
end;
$$;

create function moderacion.agregar_producto_live(p_live_id uuid, p_producto_id uuid, p_precio numeric, p_accion text) returns jsonb
language plpgsql set search_path = '' as $$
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

create function moderacion.editar_producto_live(p_live_producto_id uuid, p_precio numeric, p_descripcion text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_item public.live_productos%rowtype;
  v_live public.lives%rowtype;
  v_estado_producto public.estado_producto;
  v_precio numeric := round(p_precio, 2);
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.live_de_producto_propio(p_live_producto_id);
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  select * into v_item from public.live_productos where id = p_live_producto_id for update;
  if v_item.quitado_en is not null then return moderacion.error_producto_quitado_live(); end if;
  select estado into v_estado_producto from public.productos where id = v_item.producto_id for update;
  if v_item.estado = 'vendido' or v_estado_producto in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_item.estado = 'reservado' or v_estado_producto = 'reservado' then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'No podés cambiar el precio mientras está reservado.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 9999999999.99 then
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if v_precio <= moderacion.puja_mas_alta(v_item.producto_id) then
    return moderacion.error_live('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.');
  end if;
  update public.live_productos set precio = v_precio where id = v_item.id;
  if p_descripcion is not null then
    update public.productos set descripcion = p_descripcion where id = v_item.producto_id;
  end if;
  perform moderacion.registrar_actividad_live(v_live.id,
    case when p_descripcion is null then 'producto_precio' else 'producto_editado' end, v_item.id);
  return jsonb_build_object('ok', true, 'precio', v_precio);
end;
$$;


create or replace function public.agregar_producto_live(p_live_id uuid, p_producto_id uuid, p_precio numeric) returns jsonb
language sql security definer set search_path = '' as $$
  select moderacion.agregar_producto_live(p_live_id, p_producto_id, p_precio, 'producto_agregado');
$$;

create or replace function public.actualizar_precio_live(p_live_producto_id uuid, p_precio numeric) returns jsonb
language sql security definer set search_path = '' as $$
  select moderacion.editar_producto_live(p_live_producto_id, p_precio, null);
$$;


create or replace function public.editar_producto_live(p_live_producto_id uuid, p_precio numeric, p_descripcion text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_descripcion text := regexp_replace(coalesce(p_descripcion, ''), '^\s+|\s+$', '', 'g');
begin
  if v_error is not null then return v_error; end if;
  if char_length(v_descripcion) not between 10 and 2000 then
    return moderacion.error_live('DESCRIPCION_INVALIDA', 'La descripción tiene que tener entre 10 y 2000 caracteres.');
  end if;
  return moderacion.editar_producto_live(p_live_producto_id, p_precio, v_descripcion);
end;
$$;

create or replace function public.reordenar_productos_live(p_live_id uuid, p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_espera uuid[];
  v_ids uuid[];
  v_item_id uuid;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.tomar_live_productos(p_live_id);
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;

  select array(select id from public.live_productos where live_id = p_live_id
                and salio_en is null and quitado_en is null and id is distinct from v_live.producto_mostrado_id order by id)
    into v_espera;
  select array(select id from unnest(p_ids) id order by id) into v_ids;
  if p_ids is null or v_ids <> v_espera then
    return moderacion.error_live('LISTA_CAMBIO', 'La lista cambió. Actualizala y volvé a intentar.');
  end if;

  for v_item_id in
    with posiciones as (
      select orden, row_number() over (order by orden, id) as pos from public.live_productos where id = any(v_espera)
    )
    update public.live_productos lp set orden = p.orden
      from unnest(p_ids) with ordinality as nuevo(id, pos) join posiciones p using (pos)
     where lp.id = nuevo.id and lp.orden <> p.orden returning lp.id
  loop
    perform moderacion.registrar_actividad_live(p_live_id, 'productos_reordenados', v_item_id);
  end loop;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.quitar_producto_live(p_live_producto_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_item public.live_productos%rowtype;
  v_estado_producto public.estado_producto;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.live_de_producto_propio(p_live_producto_id);
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  if v_live.estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;
  select * into v_item from public.live_productos where id = p_live_producto_id for update;
  if v_item.quitado_en is not null then return moderacion.error_producto_quitado_live(); end if;
  select estado into v_estado_producto from public.productos where id = v_item.producto_id for share;
  if v_item.estado = 'vendido' or v_estado_producto in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_item.estado = 'reservado' or v_estado_producto = 'reservado' then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'No podés quitar un producto reservado.');
  end if;
  if v_live.vendedor_id <> auth.uid() and v_live.producto_mostrado_id = p_live_producto_id then
    return moderacion.error_live('MODERADOR_NO_PUEDE_MOSTRAR', 'Solo el vendedor puede decidir qué se muestra.');
  end if;
  update public.live_productos set quitado_en = clock_timestamp() where id = p_live_producto_id;
  -- Realtime no entrega el ítem que deja de ser visible; el evento del live permite recargar la lista.
  update public.lives set producto_mostrado_id =
    case when producto_mostrado_id = p_live_producto_id then null else producto_mostrado_id end
    where id = v_live.id;
  perform moderacion.registrar_actividad_live(v_live.id, 'producto_quitado', p_live_producto_id);
  return jsonb_build_object('ok', true);
end;
$$;

create function public.crear_producto_live(
  p_live_id uuid, p_producto_id uuid, p_titulo text, p_precio numeric, p_condicion text, p_foto_path text,
  p_descripcion text, p_mostrar boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_titulo text := regexp_replace(coalesce(p_titulo, ''), '^\s+|\s+$', '', 'g');
  v_descripcion text := regexp_replace(coalesce(p_descripcion, ''), '^\s+|\s+$', '', 'g');
  v_precio numeric := round(p_precio, 2);
  -- La URL pública sale del emisor del token firmado: el cliente no puede elegir el dominio.
  v_base text := substring((select auth.jwt()) ->> 'iss' from '^(https?://.+)/auth/v1/?$');
  v_producto public.productos%rowtype;
  v_live public.lives%rowtype;
  v_vendedor_id uuid;
  v_foto text;
  v_item_id uuid;
  v_alta jsonb;
begin
  if v_error is not null then return v_error; end if;
  if p_live_id is null or p_producto_id is null then
    return moderacion.error_live('DATOS_INVALIDOS', 'Revisá los datos del producto.');
  end if;
  if char_length(v_titulo) not between 5 and 120 then
    return moderacion.error_live('TITULO_INVALIDO', 'El título tiene que tener entre 5 y 120 caracteres.');
  end if;
  if p_descripcion is not null and char_length(v_descripcion) not between 10 and 2000 then
    return moderacion.error_live('DESCRIPCION_INVALIDA', 'La descripción tiene que tener entre 10 y 2000 caracteres.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 999999 then -- mismo tope que el formulario de publicar
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if p_condicion is null
     or p_condicion <> all (pg_catalog.enum_range(null::public.condicion_producto)::text[]) then
    return moderacion.error_live('CONDICION_INVALIDA', 'Elegí la condición del producto.');
  end if;
  -- La foto se sube a la carpeta de quien llama: no se amplían permisos de Storage.
  -- La descarga por URL conocida sigue siendo pública, igual que para el resto del catálogo.
  if v_base is null or p_foto_path is null or p_foto_path !~ ('^' || v_usuario::text
       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$') then
    return moderacion.error_live('FOTO_INVALIDA', 'Volvé a subir la foto.');
  end if;
  v_foto := v_base || '/storage/v1/object/public/fotos-productos/' || p_foto_path;

  -- El candado de carga por dueño va antes de cualquier candado de filas.
  select vendedor_id into v_vendedor_id from public.lives where id = p_live_id
    and (vendedor_id = v_usuario or moderacion.permiso_live(id, 'productos'));
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.carga:' || v_vendedor_id::text, 0));

  -- Revalidar bajo el candado del live antes de consultar por un ID de producto.
  select * into v_live from moderacion.tomar_live_productos(p_live_id);
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if p_mostrar is true and v_live.vendedor_id <> v_usuario then
    return moderacion.error_live('MODERADOR_NO_PUEDE_MOSTRAR', 'Solo el vendedor puede decidir qué se muestra.');
  end if;

  select * into v_producto from public.productos where id = p_producto_id;
  if found then
    select id into v_item_id from public.live_productos where live_id = p_live_id and producto_id = p_producto_id;
    if v_item_id is not null and v_producto.vendedor_id = v_live.vendedor_id and v_producto.titulo = v_titulo
       and v_producto.precio_base = v_precio and v_producto.condicion::text = p_condicion
       and v_producto.descripcion = v_descripcion and v_producto.fotos = jsonb_build_array(v_foto) then
      return jsonb_build_object('ok', true, 'producto_id', p_producto_id, 'live_producto_id', v_item_id);
    end if;
    return moderacion.error_live('SOLICITUD_REUSADA', 'No pudimos repetir la carga. Volvé a abrir la carga rápida.');
  end if;

  -- Menos de 12 h: la limpieza de huérfanas (24 h) no puede borrarla mientras se usa.
  if not exists (
    select 1 from storage.objects where bucket_id = 'fotos-productos' and name = p_foto_path
      and created_at > clock_timestamp() - interval '12 hours'
  ) then
    return moderacion.error_live('FOTO_INVALIDA', 'Volvé a subir la foto.');
  end if;
  if v_live.estado = 'finalizado' then return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.'); end if;

  -- El bloque deshace el producto si el live lo rechaza.
  begin
    insert into public.productos (id, tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, descripcion, condicion, precio_base, fotos)
    values (p_producto_id, (select id from public.tiendas where usuario_id = v_live.vendedor_id), v_live.vendedor_id,
      'otros', 'otros-otros', v_titulo, v_descripcion, p_condicion::public.condicion_producto, v_precio, jsonb_build_array(v_foto))
    on conflict (id) do nothing;
    -- Otro vendedor usó el mismo id a la vez (el candado es por vendedor).
    if not found then
      return moderacion.error_live('SOLICITUD_REUSADA', 'No pudimos repetir la carga. Volvé a abrir la carga rápida.');
    end if;
    v_alta := moderacion.agregar_producto_live(p_live_id, p_producto_id, v_precio, 'producto_creado');
    if not (v_alta ->> 'ok')::boolean then
      raise exception using errcode = 'RMT01';
    end if;
    if p_mostrar is true then
      v_error := public.mostrar_producto_live(p_live_id, (v_alta ->> 'live_producto_id')::uuid);
      if not (v_error ->> 'ok')::boolean then
        v_alta := v_error;
        raise exception using errcode = 'RMT01';
      end if;
    end if;
  exception when sqlstate 'RMT01' then
    return v_alta;
  end;
  return jsonb_build_object('ok', true, 'producto_id', p_producto_id, 'live_producto_id', v_alta -> 'live_producto_id');
end;
$$;


-- Se conservan las llamadas existentes sin p_mostrar (con y sin descripción).
create or replace function public.crear_producto_live(
  p_live_id uuid, p_producto_id uuid, p_titulo text, p_precio numeric, p_condicion text, p_foto_path text, p_descripcion text
) returns jsonb
language sql security definer set search_path = '' as $$
  select public.crear_producto_live(p_live_id, p_producto_id, p_titulo, p_precio, p_condicion, p_foto_path, p_descripcion, false);
$$;

revoke all on function moderacion.agregar_producto_live(uuid,uuid,numeric,text), moderacion.editar_producto_live(uuid,numeric,text)
  from public, anon, authenticated, service_role;
revoke all on function public.crear_producto_live(uuid,uuid,text,numeric,text,text,text,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.crear_producto_live(uuid,uuid,text,numeric,text,text,text,boolean)
  to authenticated, service_role;


create or replace function public.enviar_mensaje_live(p_live_id uuid, p_texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_texto text := regexp_replace(coalesce(p_texto, ''), '^\s+|\s+$', '', 'g');
  v_vendedor_id uuid;
  v_id uuid;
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
  if (select count(*) from public.live_mensajes
       where usuario_id = auth.uid() and created_at > clock_timestamp() - interval '10 seconds') >= 5 then
    return moderacion.error_live('LIMITE_MENSAJES', 'Estás escribiendo muy rápido. Esperá unos segundos.');
  end if;
  insert into public.live_mensajes (live_id, usuario_id, autor_nombre, texto, es_vendedor, es_moderador)
  values (p_live_id, auth.uid(), moderacion.nombre_corto(auth.uid()), v_texto, v_vendedor_id = auth.uid(),
    moderacion.permiso_live(p_live_id, 'chat'))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'mensaje_id', v_id);
end;
$$;

create or replace function public.ocultar_mensaje_live(p_mensaje_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_autor_id uuid;
begin
  if v_error is not null then return v_error; end if;
  select l.* into v_live from public.live_mensajes m join public.lives l on l.id = m.live_id
   where m.id = p_mensaje_id and (l.vendedor_id = auth.uid() or moderacion.permiso_live(l.id, 'chat'))
   for no key update of l;
  if not found or (v_live.vendedor_id <> auth.uid() and not moderacion.permiso_live(v_live.id, 'chat')) then
    return moderacion.error_live('MENSAJE_NO_ENCONTRADO', 'Mensaje no encontrado.');
  end if;
  if v_live.vendedor_id <> auth.uid() then
    select usuario_id into v_autor_id from public.live_mensajes where id = p_mensaje_id;
    if v_autor_id = v_live.vendedor_id then
      return moderacion.error_live('MENSAJE_DEL_VENDEDOR', 'No podés ocultar un mensaje del vendedor.');
    end if;
  end if;
  update public.live_mensajes set oculto_en = clock_timestamp() where id = p_mensaje_id and oculto_en is null;
  if found then
    update public.lives set mensajes_ocultos = array_append(mensajes_ocultos, p_mensaje_id) where id = v_live.id;
    perform moderacion.registrar_actividad_live(v_live.id, 'mensaje_ocultado', p_mensaje_id => p_mensaje_id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.reservar_producto_live(p_live_producto_id uuid, p_precio_visto numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_item public.live_productos%rowtype;
  v_live public.lives%rowtype;
  v_producto public.productos%rowtype;
  v_subasta public.subastas%rowtype;
  v_vendedor_id uuid;
  v_ahora timestamptz;
  v_vence timestamptz;
  v_reserva_id uuid;
begin
  if v_error is not null then return v_error; end if;

  select lp.* into v_item from public.live_productos lp where lp.id = p_live_producto_id;
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  select vendedor_id into v_vendedor_id from public.lives where id = v_item.live_id;
  if v_vendedor_id = auth.uid() then
    return moderacion.error_live('PROPIO_PRODUCTO', 'No podés comprar tu propio producto.');
  end if;

  -- Serializa los toques del mismo comprador para que el tope no se esquive en paralelo.
  -- Va antes de la subasta: quien tiene candados de filas nunca espera este.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.reserva:' || auth.uid()::text, 0));

  select * into v_subasta from public.subastas where producto_id = v_item.producto_id for update;
  -- Una reserva vencida no espera al cron.
  perform moderacion.cerrar_reserva(id, 'vencida') from public.live_reservas
    where producto_id = v_item.producto_id and estado = 'abierta' and vence_en <= clock_timestamp();

  select * into v_live from public.lives where id = v_item.live_id for share;
  if moderacion.permiso_live(v_live.id, 'cualquiera') then
    return moderacion.error_live('MODERADOR_NO_PUEDE_COMPRAR', 'No podés reservar productos mientras ayudás en este live.');
  end if;
  select * into v_item from public.live_productos where id = p_live_producto_id for update;
  select * into v_producto from public.productos where id = v_item.producto_id for update;
  -- Releída con el producto bloqueado: incluye una subasta recién creada.
  select * into v_subasta from public.subastas where producto_id = v_item.producto_id for update;

  if v_live.estado <> 'en_vivo' then
    return moderacion.error_live('LIVE_NO_ACTIVO', 'El live no está al aire.');
  end if;
  if v_item.quitado_en is not null then return moderacion.error_producto_quitado_live(); end if;
  if v_item.salio_en is null then
    return moderacion.error_live('PRODUCTO_PROXIMAMENTE', 'Este producto todavía no salió. Esperá a que aparezca en el live.');
  end if;
  if v_item.estado = 'vendido' or v_producto.estado in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_producto.estado = 'reservado' and v_subasta.estado = 'finalizada' then
    return moderacion.error_live('SUBASTA_TERMINADA', 'La subasta de este producto ya terminó.');
  end if;
  if v_item.estado = 'reservado' or v_producto.estado = 'reservado' then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'Otra persona lo reservó primero.');
  end if;
  if v_producto.estado not in ('borrador', 'activo_precio_fijo', 'en_subasta') then
    return moderacion.error_live('PRODUCTO_NO_DISPONIBLE', 'Este producto no está disponible.');
  end if;
  -- También quien liberó: si no, reservar y liberar sin parar mantendría la subasta en pausa.
  if exists (
    select 1 from public.live_reservas
    where live_id = v_item.live_id and producto_id = v_item.producto_id
      and comprador_id = auth.uid() and estado in ('vencida', 'liberada')
  ) then
    return moderacion.error_live('RESERVA_VENCIDA_PREVIA', 'Ya reservaste este producto en este live: no podés reservarlo de nuevo.');
  end if;
  if p_precio_visto is distinct from v_item.precio then
    return moderacion.error_live('PRECIO_CAMBIO', 'El precio cambió. Revisá el nuevo precio.')
      || jsonb_build_object('precio', v_item.precio);
  end if;

  v_ahora := clock_timestamp();
  if v_subasta.estado = 'activa' and (v_subasta.finaliza_en <= v_ahora or exists (
    select 1 from moderacion.resultados_en_revision where subasta_id = v_subasta.id and resuelto_en is null
  )) then
    return moderacion.error_live('SUBASTA_TERMINADA', 'La subasta de este producto ya terminó.');
  end if;
  if v_item.precio <= moderacion.puja_mas_alta(v_item.producto_id) then
    return moderacion.error_live('PRECIO_NO_SUPERA_PUJA', 'El precio ya no supera la puja más alta de la subasta.');
  end if;

  if (select count(*) from public.live_reservas
       where comprador_id = auth.uid() and estado = 'abierta' and vence_en > v_ahora) >= 3 then
    return moderacion.error_live('LIMITE_RESERVAS',
      'Ya tenés 3 reservas abiertas. Pagá o liberá alguna para reservar otro producto.');
  end if;

  v_vence := v_ahora + interval '15 minutes';
  insert into public.live_reservas (
    live_id, live_producto_id, producto_id, subasta_id, vendedor_id, comprador_id, precio, moneda, vence_en,
    producto_estado_previo, subasta_estado_previo, tiempo_restante
  )
  values (
    v_item.live_id, v_item.id, v_item.producto_id,
    case when v_subasta.estado in ('activa', 'programada') then v_subasta.id end,
    v_vendedor_id, auth.uid(), v_item.precio, v_item.moneda, v_vence, v_producto.estado,
    case when v_subasta.estado in ('activa', 'programada') then v_subasta.estado end,
    case when v_subasta.estado = 'activa' then v_subasta.finaliza_en - v_ahora end
  )
  returning id into v_reserva_id;

  update public.subastas set estado = 'pausada' where id = v_subasta.id and estado in ('activa', 'programada');
  update public.productos set estado = 'reservado' where id = v_item.producto_id;
  update public.live_productos
     set estado = 'reservado', vence_en = v_vence,
         comprador_nombre = moderacion.nombre_corto(auth.uid())
   where id = v_item.id;

  return jsonb_build_object('ok', true, 'reserva_id', v_reserva_id, 'precio', v_item.precio, 'vence_en', v_vence);
end;
$$;
