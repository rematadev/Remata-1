-- S2: nombre de usuario propio para cada cuenta (compradora o vendedora).
-- 3-20 caracteres [a-z0-9_], guardado en minúsculas, único. Nullable: las
-- cuentas existentes lo eligen la próxima vez que entran. Re-runnable.

alter table public.usuarios add column if not exists nombre_usuario text;

alter table public.usuarios drop constraint if exists usuarios_nombre_usuario_formato_chk;
alter table public.usuarios add constraint usuarios_nombre_usuario_formato_chk
  check (nombre_usuario ~ '^[a-z0-9_]{3,20}$');

-- The check only admits lowercase, so a plain unique index is case-insensitive.
create unique index if not exists usuarios_nombre_usuario_key
  on public.usuarios (nombre_usuario)
  where nombre_usuario is not null;

-- Availability is public by design (signup form). Only returns a boolean,
-- never the id or phone. SECURITY DEFINER: usuarios RLS hides other rows.
create or replace function public.nombre_usuario_disponible(p_nombre_usuario text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_nombre text := lower(btrim(coalesce(p_nombre_usuario, '')));
begin
  if v_nombre !~ '^[a-z0-9_]{3,20}$' then
    return false;
  end if;

  return not exists (
    select 1 from public.usuarios as u where u.nombre_usuario = v_nombre
  );
end;
$$;

revoke all on function public.nombre_usuario_disponible(text) from public;
revoke all on function public.nombre_usuario_disponible(text) from anon, authenticated;
grant execute on function public.nombre_usuario_disponible(text) to anon, authenticated, service_role;

comment on function public.nombre_usuario_disponible(text) is
'true si el nombre de usuario tiene formato válido y nadie lo usa. Pública: no devuelve id ni teléfono.';

-- Server-only: the login and recovery actions resolve username -> auth phone
-- (E.164 without plus, as stored in auth.users.phone) with the service-role
-- key. Never callable by anon or authenticated.
create or replace function public.telefono_de_usuario(p_nombre_usuario text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.phone::text
  from public.usuarios as u
  join auth.users as a on a.id = u.id
  where u.nombre_usuario = lower(btrim(p_nombre_usuario))
$$;

revoke all on function public.telefono_de_usuario(text) from public;
revoke all on function public.telefono_de_usuario(text) from anon, authenticated;
grant execute on function public.telefono_de_usuario(text) to service_role;

comment on function public.telefono_de_usuario(text) is
'Teléfono de auth (E.164 sin +) del nombre de usuario, o null. Solo service_role (login y recuperación del lado del servidor).';

-- Sets the caller's own username only if they don't have one yet.
-- SECURITY INVOKER on purpose: it runs under usuarios RLS (own row only), so
-- it cannot touch other rows; the unique index enforces cross-row uniqueness
-- even though the caller cannot see other rows.
create or replace function public.establecer_nombre_usuario(p_nombre_usuario text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_nombre text := lower(btrim(coalesce(p_nombre_usuario, '')));
  v_actual text;
  v_existe boolean;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'Tu sesión ya no está activa.');
  end if;

  if v_nombre !~ '^[a-z0-9_]{3,20}$' then
    return jsonb_build_object('ok', false, 'error',
      'El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.');
  end if;

  select true, u.nombre_usuario into v_existe, v_actual
  from public.usuarios as u
  where u.id = v_user_id;

  if v_existe is null then
    return jsonb_build_object('ok', false, 'error', 'Primero completa tu perfil.');
  end if;

  if v_actual is not null then
    return jsonb_build_object('ok', false, 'error', 'Tu cuenta ya tiene un usuario.');
  end if;

  begin
    update public.usuarios
    set nombre_usuario = v_nombre
    where id = v_user_id and nombre_usuario is null;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'Ese usuario ya está en uso.');
  end;

  if not found then
    -- A concurrent call set it between the read and the update.
    return jsonb_build_object('ok', false, 'error', 'Tu cuenta ya tiene un usuario.');
  end if;

  return jsonb_build_object('ok', true, 'nombre_usuario', v_nombre);
end;
$$;

revoke all on function public.establecer_nombre_usuario(text) from public;
revoke all on function public.establecer_nombre_usuario(text) from anon, authenticated;
grant execute on function public.establecer_nombre_usuario(text) to authenticated, service_role;

comment on function public.establecer_nombre_usuario(text) is
'Fija el nombre de usuario del llamador si todavía no tiene uno. Devuelve {ok, nombre_usuario} o {ok:false, error}.';

-- complete_vendedor_onboarding: new optional p_nombre_usuario. The 3-argument
-- version is dropped so 3-argument calls resolve to this one via the default
-- (keeping both would make them ambiguous). Same SECURITY INVOKER behavior.
-- An existing username is never overwritten.
drop function if exists public.complete_vendedor_onboarding(text, text, text);

create or replace function public.complete_vendedor_onboarding(
  p_nombre_completo text,
  p_telefono text,
  p_store_slug text,
  p_nombre_usuario text default null
)
returns table (
  usuario_id uuid,
  telefono text,
  nombre_completo text,
  es_vendedor boolean,
  tienda_id uuid,
  store_slug text
)
language plpgsql
as $$
declare
  v_user_id uuid := auth.uid();
  v_constraint text;
begin
  p_nombre_completo := btrim(coalesce(p_nombre_completo, ''));
  p_telefono := btrim(coalesce(p_telefono, ''));
  p_store_slug := lower(btrim(coalesce(p_store_slug, '')));
  p_nombre_usuario := nullif(lower(btrim(coalesce(p_nombre_usuario, ''))), '');

  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  if char_length(p_nombre_completo) < 3 or char_length(p_nombre_completo) > 80 then
    raise exception 'nombre_completo must have between 3 and 80 characters';
  end if;

  if p_telefono !~ '^[67][0-9]{7}$' then
    raise exception 'telefono must match Bolivia mobile format';
  end if;

  if p_store_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' or char_length(p_store_slug) < 3 or char_length(p_store_slug) > 24 then
    raise exception 'store_slug must have a valid format';
  end if;

  if p_nombre_usuario is not null and p_nombre_usuario !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.';
  end if;

  begin
    insert into public.usuarios (id, telefono, nombre_completo, es_vendedor, nombre_usuario)
    values (v_user_id, p_telefono, p_nombre_completo, true, p_nombre_usuario)
    on conflict on constraint usuarios_pkey do update
    set telefono = excluded.telefono,
        nombre_completo = excluded.nombre_completo,
        es_vendedor = true,
        nombre_usuario = coalesce(public.usuarios.nombre_usuario, excluded.nombre_usuario);
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'usuarios_nombre_usuario_key' then
      -- Distinct message: the web action maps generic duplicate-key errors to a slug conflict.
      raise exception 'Ese usuario ya está en uso.' using errcode = 'unique_violation';
    end if;
    raise;
  end;

  insert into public.tiendas (usuario_id, slug)
  values (v_user_id, p_store_slug)
  on conflict on constraint tiendas_usuario_id_key do update
  set slug = excluded.slug;

  return query
  select
    u.id,
    u.telefono,
    u.nombre_completo,
    u.es_vendedor,
    t.id,
    t.slug
  from public.usuarios as u
  join public.tiendas as t
    on t.usuario_id = u.id
  where u.id = v_user_id;
end;
$$;

grant execute on function public.complete_vendedor_onboarding(text, text, text, text) to authenticated, service_role;

comment on function public.complete_vendedor_onboarding(text, text, text, text) is
'Completa en una sola transaccion el alta de usuario vendedor y su tienda asociada usando auth.uid(). p_nombre_usuario opcional; no pisa uno existente.';
