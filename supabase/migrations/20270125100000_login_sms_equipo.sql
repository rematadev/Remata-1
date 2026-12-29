-- El navegador recibe identificadores aleatorios; el servidor solo persiste sus resúmenes.
create schema if not exists private;
create table private.desafios_login (
  desafio_hash text primary key check (desafio_hash ~ '^[0-9a-f]{64}$'),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  intentos smallint not null default 0 check (intentos between 0 and 5),
  recordar boolean not null, mantener boolean not null, debil boolean not null,
  destino text not null,
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null default now() + interval '5 minutes'
);
create table private.equipos_login (
  equipo_hash text primary key check (equipo_hash ~ '^[0-9a-f]{64}$'),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null default now() + interval '30 days'
);
create table private.sesiones_login_aprobadas (
  sesion_id uuid primary key references auth.sessions(id) on delete cascade,
  usuario_id uuid not null references auth.users(id) on delete cascade
);
create index on private.desafios_login (usuario_id);
create index on private.equipos_login (usuario_id);
create index on private.sesiones_login_aprobadas (usuario_id);
create index on private.desafios_login (vence_en);
create index on private.equipos_login (vence_en);
revoke all on private.desafios_login, private.equipos_login, private.sesiones_login_aprobadas
  from public, anon, authenticated, service_role;

create function private.purgar_login_sms_equipo() returns void
language sql security definer set search_path = '' as $$
  delete from private.desafios_login where vence_en <= now();
  delete from private.equipos_login where vence_en <= now();
$$;
revoke all on function private.purgar_login_sms_equipo() from public, anon, authenticated, service_role;
select cron.schedule('purgar-login-sms-equipo', '19 * * * *', 'select private.purgar_login_sms_equipo()');

create function private.revocar_equipos_login() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.desafios_login where usuario_id = new.id;
  delete from private.equipos_login where usuario_id = new.id;
  return new;
end;
$$;
revoke all on function private.revocar_equipos_login() from public, anon, authenticated, service_role;
create trigger revocar_equipos_login after update of encrypted_password, phone on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password or old.phone is distinct from new.phone)
  execute function private.revocar_equipos_login();

-- Una sesión pendiente (solo contraseña) sigue siendo válida para Auth: sin esto podría
-- poner y confirmar otro celular. No es SECURITY DEFINER porque necesita ver el rol real.
-- El borrado lógico ofusca el celular y tiene que seguir funcionando.
create function private.proteger_telefono_confirmado() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'supabase_auth_admin' and old.phone_confirmed_at is not null
    and coalesce(old.phone, '') <> '' and new.phone is distinct from old.phone
    and new.deleted_at is null then
    raise exception 'El celular confirmado no se puede cambiar.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.proteger_telefono_confirmado()
  from public, anon, authenticated, service_role, supabase_auth_admin;
create trigger proteger_telefono_confirmado before update of phone on auth.users
  for each row execute function private.proteger_telefono_confirmado();

create function public.cuenta_habilitada_recuperacion(p_usuario_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = p_usuario_id and deleted_at is null
    and (banned_until is null or banned_until <= now()))
    and not exists (select 1 from moderacion.cuentas where usuario_id = p_usuario_id);
$$;

-- Corte único durante la ventana de mantenimiento, antes de activar el hook.
-- Solo se conservan sesiones vigentes de cuentas habilitadas con nombre de usuario,
-- aunque no tengan contraseña guardada. Nunca se repite el corte al renovar.
insert into private.sesiones_login_aprobadas(sesion_id, usuario_id)
  select s.id, s.user_id from auth.sessions s
  join public.usuarios p on p.id = s.user_id
  where (s.not_after is null or s.not_after > now())
    and p.nombre_usuario is not null
    and public.cuenta_habilitada_recuperacion(s.user_id);

create function public.necesita_alta_sms(p_telefono text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u left join public.usuarios p on p.id = u.id
    where u.phone = p_telefono and p.nombre_usuario is null
      and public.cuenta_habilitada_recuperacion(u.id)
  );
$$;
revoke all on function public.necesita_alta_sms(text) from public, anon, authenticated, supabase_auth_admin;
grant execute on function public.necesita_alta_sms(text) to service_role;

create function public.iniciar_desafio_login(
  p_usuario_id uuid, p_desafio text, p_equipo text, p_recordar boolean,
  p_mantener boolean, p_debil boolean, p_destino text
) returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_desafio is null or p_desafio !~ '^[0-9a-f]{64}$' or p_equipo is null
    or (p_equipo <> '' and p_equipo !~ '^[0-9a-f]{64}$')
    or p_recordar is null or p_mantener is null or p_debil is null or p_destino is null
    or not public.cuenta_habilitada_recuperacion(p_usuario_id) then return 'rechazado'; end if;

  perform 1 from auth.users u join public.usuarios p on p.id = u.id
    where u.id = p_usuario_id and u.phone ~ '^[0-9]+$' and p.nombre_usuario is not null for share of u;
  if not found then return 'rechazado'; end if;
  if exists (select 1 from private.equipos_login where equipo_hash = p_equipo
             and usuario_id = p_usuario_id and vence_en > now()) then return 'confiable'; end if;

  insert into private.desafios_login (desafio_hash, usuario_id, recordar, mantener, debil, destino)
    values (p_desafio, p_usuario_id, p_recordar, p_mantener, p_debil, p_destino) on conflict do nothing;
  if not found then return 'rechazado'; end if;
  return 'sms';
end;
$$;

-- La reserva atómica limita también los intentos simultáneos.
create function public.consultar_desafio_login(p_desafio text) returns table(usuario_id uuid, telefono text)
language sql security definer set search_path = '' as $$
  update private.desafios_login d set intentos = intentos + 1 from auth.users u
  where d.desafio_hash = p_desafio and d.intentos < 5 and d.vence_en > now()
    and u.id = d.usuario_id and public.cuenta_habilitada_recuperacion(u.id)
  returning u.id, u.phone::text;
$$;

create function public.consumir_desafio_login(p_desafio text, p_usuario_id uuid, p_equipo text)
returns table(recordar boolean, mantener boolean, debil boolean, destino text)
language plpgsql security definer set search_path = '' as $$
declare d private.desafios_login%rowtype;
begin
  if p_equipo is null or p_equipo !~ '^[0-9a-f]{64}$' then return; end if;
  perform 1 from auth.users where id = p_usuario_id for share;
  if not public.cuenta_habilitada_recuperacion(p_usuario_id) then return; end if;
  delete from private.desafios_login where desafio_hash = p_desafio
    and usuario_id = p_usuario_id and vence_en > now() returning * into d;
  if not found then return; end if;
  recordar := false;
  if d.recordar and not d.debil then
    insert into private.equipos_login(equipo_hash, usuario_id) values (p_equipo, p_usuario_id)
      on conflict do nothing;
    recordar := found;
  end if;
  mantener := d.mantener; debil := d.debil; destino := d.destino;
  return next;
end;
$$;

create function public.aprobar_sesion_login(p_usuario_id uuid, p_sesion_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.cuenta_habilitada_recuperacion(p_usuario_id) or not exists (
    select 1 from auth.users u join public.usuarios p on p.id = u.id
      where u.id = p_usuario_id and p.nombre_usuario is not null
        and nullif(u.encrypted_password, '') is not null
  ) then return false; end if;
  insert into private.sesiones_login_aprobadas(sesion_id, usuario_id)
    select id, user_id from auth.sessions where id = p_sesion_id and user_id = p_usuario_id
      and (not_after is null or not_after > now()) on conflict do nothing;
  return exists (select 1 from private.sesiones_login_aprobadas
    where sesion_id = p_sesion_id and usuario_id = p_usuario_id);
end;
$$;

revoke all on function public.iniciar_desafio_login(uuid,text,text,boolean,boolean,boolean,text),
  public.consultar_desafio_login(text), public.consumir_desafio_login(text,uuid,text),
  public.cuenta_habilitada_recuperacion(uuid), public.aprobar_sesion_login(uuid,uuid)
  from public, anon, authenticated, supabase_auth_admin;
grant execute on function public.iniciar_desafio_login(uuid,text,text,boolean,boolean,boolean,text),
  public.consultar_desafio_login(text), public.consumir_desafio_login(text,uuid,text),
  public.cuenta_habilitada_recuperacion(uuid), public.aprobar_sesion_login(uuid,uuid) to service_role;

-- Custom Access Token Hook de Supabase. El rol pendiente no existe en PostgreSQL:
-- no tiene privilegios de usuario de Remata, tampoco si el token se renueva.
create function public.login_access_token_hook(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  claims jsonb := event->'claims';
  usuario uuid;
  sesion uuid;
  aprobado boolean := false;
begin
  begin
    usuario := (event->>'user_id')::uuid;
    sesion := (claims->>'session_id')::uuid;
  exception when invalid_text_representation then
    sesion := null;
  end;
  if sesion is not null and usuario is not null then
    aprobado := exists (select 1 from private.sesiones_login_aprobadas
      where sesion_id = sesion and usuario_id = usuario);
    -- remata_alta tampoco existe como rol PostgreSQL. El servidor permite solo
    -- completar credenciales con OTP reciente, sin registrar una aprobación.
    if not aprobado and event->>'authentication_method' in ('otp','signup')
      and public.cuenta_habilitada_recuperacion(usuario)
      and exists (select 1 from auth.sessions where id = sesion and user_id = usuario
        and (not_after is null or not_after > now()))
      and not exists (select 1 from public.usuarios where id = usuario and nombre_usuario is not null)
    then
      return jsonb_build_object('claims', jsonb_set(claims, '{role}', '"remata_alta"'::jsonb));
    end if;
  end if;
  if not aprobado then
    claims := jsonb_set(claims, '{role}', '"remata_pendiente"'::jsonb);
  end if;
  return jsonb_build_object('claims', claims);
end;
$$;
revoke all on function public.login_access_token_hook(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.login_access_token_hook(jsonb) to supabase_auth_admin;
