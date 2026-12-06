-- S1/S2/S4/S5/S6 (L4): datos de la cuenta. Nullable en la base: las cuentas
-- existentes los completan al entrar (gate de la app). Con valor, se validan.
-- Re-runnable.

alter table public.usuarios add column if not exists nombre text;
alter table public.usuarios add column if not exists apellido text;
alter table public.usuarios add column if not exists email text;
alter table public.usuarios add column if not exists ciudad text;
alter table public.usuarios add column if not exists zona text;
alter table public.usuarios add column if not exists mostrar_telefono boolean not null default false;

-- Letters (incl. accents, ñ, ü), spaces, apostrophe and hyphen; starts and
-- ends with a letter so '--' or "''" are not names.
alter table public.usuarios drop constraint if exists usuarios_nombre_chk;
alter table public.usuarios add constraint usuarios_nombre_chk check (
  char_length(btrim(nombre)) between 2 and 40
  and nombre ~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]([A-Za-zÁÉÍÓÚÜÑáéíóúüñ'' -]*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])?$'
);

alter table public.usuarios drop constraint if exists usuarios_apellido_chk;
alter table public.usuarios add constraint usuarios_apellido_chk check (
  char_length(btrim(apellido)) between 2 and 40
  and apellido ~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]([A-Za-zÁÉÍÓÚÜÑáéíóúüñ'' -]*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])?$'
);

alter table public.usuarios drop constraint if exists usuarios_email_chk;
alter table public.usuarios add constraint usuarios_email_chk check (
  email = lower(email)
  and char_length(email) <= 254
  and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
);

-- The check only admits lowercase, so a plain unique index is case-insensitive.
create unique index if not exists usuarios_email_key
  on public.usuarios (email)
  where email is not null;

alter table public.usuarios drop constraint if exists usuarios_ciudad_chk;
alter table public.usuarios add constraint usuarios_ciudad_chk check (
  ciudad in (
    'Santa Cruz de la Sierra', 'La Paz', 'El Alto', 'Cochabamba', 'Sucre',
    'Oruro', 'Potosí', 'Tarija', 'Trinidad', 'Cobija'
  )
);

alter table public.usuarios drop constraint if exists usuarios_zona_chk;
alter table public.usuarios add constraint usuarios_zona_chk check (
  char_length(btrim(zona)) <= 60
);

-- Normalizes the account data and keeps nombre_completo (read everywhere)
-- in sync with nombre + apellido. Blank values become null. Runs for every
-- role; it only touches the row being written.
create or replace function public.usuarios_normalizar_datos_cuenta()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.nombre := nullif(btrim(new.nombre), '');
  new.apellido := nullif(btrim(new.apellido), '');
  new.email := nullif(lower(btrim(new.email)), '');
  new.ciudad := nullif(btrim(new.ciudad), '');
  new.zona := nullif(btrim(new.zona), '');

  if new.nombre is not null and new.apellido is not null then
    -- 40 + 1 + 40 can exceed the 80-character nombre_completo check.
    new.nombre_completo := btrim(left(new.nombre || ' ' || new.apellido, 80));
  end if;

  return new;
end;
$$;

drop trigger if exists usuarios_normalizar_datos_cuenta on public.usuarios;
create trigger usuarios_normalizar_datos_cuenta
  before insert or update on public.usuarios
  for each row
  execute function public.usuarios_normalizar_datos_cuenta();

revoke all on function public.usuarios_normalizar_datos_cuenta() from public;
revoke all on function public.usuarios_normalizar_datos_cuenta() from anon, authenticated;

-- complete_vendedor_onboarding with the account data. nombre, apellido and
-- email are required parameters here (S2), which also keeps 3- and
-- 4-argument calls unambiguous: they still resolve to the existing
-- (text, text, text, text default null) signature, now a thin wrapper.
-- On an existing row, a null optional value keeps what is stored.
create or replace function public.complete_vendedor_onboarding(
  p_nombre_completo text,
  p_telefono text,
  p_store_slug text,
  p_nombre text,
  p_apellido text,
  p_email text,
  p_nombre_usuario text default null,
  p_ciudad text default null,
  p_zona text default null,
  p_mostrar_telefono boolean default null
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
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_constraint text;
  v_nuevo boolean := p_nombre is not null or p_apellido is not null or p_email is not null;
begin
  p_nombre_completo := btrim(coalesce(p_nombre_completo, ''));
  p_telefono := btrim(coalesce(p_telefono, ''));
  p_store_slug := lower(btrim(coalesce(p_store_slug, '')));
  p_nombre_usuario := nullif(lower(btrim(coalesce(p_nombre_usuario, ''))), '');
  p_nombre := nullif(btrim(p_nombre), '');
  p_apellido := nullif(btrim(p_apellido), '');
  p_email := nullif(lower(btrim(p_email)), '');
  p_ciudad := nullif(btrim(p_ciudad), '');
  p_zona := nullif(btrim(p_zona), '');

  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  -- Callers of the new signature must send the three required fields; the
  -- legacy wrapper passes all three as null.
  if v_nuevo and (p_nombre is null or p_apellido is null or p_email is null) then
    raise exception 'Nombre, apellido y email son obligatorios.';
  end if;

  if p_nombre is not null and p_apellido is not null then
    p_nombre_completo := btrim(left(p_nombre || ' ' || p_apellido, 80));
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
    insert into public.usuarios (
      id, telefono, nombre_completo, es_vendedor, nombre_usuario,
      nombre, apellido, email, ciudad, zona, mostrar_telefono
    )
    values (
      v_user_id, p_telefono, p_nombre_completo, true, p_nombre_usuario,
      p_nombre, p_apellido, p_email, p_ciudad, p_zona, coalesce(p_mostrar_telefono, false)
    )
    on conflict on constraint usuarios_pkey do update
    set telefono = excluded.telefono,
        nombre_completo = excluded.nombre_completo,
        es_vendedor = true,
        nombre_usuario = coalesce(public.usuarios.nombre_usuario, excluded.nombre_usuario),
        nombre = coalesce(p_nombre, public.usuarios.nombre),
        apellido = coalesce(p_apellido, public.usuarios.apellido),
        email = coalesce(p_email, public.usuarios.email),
        ciudad = coalesce(p_ciudad, public.usuarios.ciudad),
        zona = coalesce(p_zona, public.usuarios.zona),
        mostrar_telefono = coalesce(p_mostrar_telefono, public.usuarios.mostrar_telefono);
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    -- Distinct messages: the web action maps generic duplicate-key errors to a slug conflict.
    if v_constraint = 'usuarios_nombre_usuario_key' then
      raise exception 'Ese usuario ya está en uso.' using errcode = 'unique_violation';
    end if;
    if v_constraint = 'usuarios_email_key' then
      raise exception 'Ese email ya está en uso.' using errcode = 'unique_violation';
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

comment on function public.complete_vendedor_onboarding(text, text, text, text, text, text, text, text, text, boolean) is
'Alta de usuario vendedor + tienda con los datos de la cuenta (nombre, apellido, email obligatorios; ciudad, zona, mostrar_telefono opcionales) usando auth.uid(). No pisa un nombre de usuario existente; un email repetido da "Ese email ya está en uso.".';

-- Legacy signature (3- and 4-argument calls): same behavior as before,
-- delegating to the full version without account data.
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
set search_path = ''
as $$
begin
  return query
  select *
  from public.complete_vendedor_onboarding(
    p_nombre_completo, p_telefono, p_store_slug,
    null::text, null::text, null::text,
    p_nombre_usuario
  );
end;
$$;

comment on function public.complete_vendedor_onboarding(text, text, text, text) is
'Firma anterior (sin datos de la cuenta). Delega en la versión completa.';

-- perfiles_publicos (S6): adds telefono only when the user opted in with
-- mostrar_telefono (null otherwise), plus ciudad and zona. Never email,
-- nombre_usuario or the private columns. Same owner-rights behavior as in
-- 20261205140000: it reads every row past the own-row usuarios RLS.
create or replace view public.perfiles_publicos
with (security_invoker = false)
as
select
  u.id,
  u.nombre_completo,
  u.es_vendedor,
  case when u.mostrar_telefono then u.telefono end as telefono,
  u.ciudad,
  u.zona
from public.usuarios as u;

alter view public.perfiles_publicos owner to postgres;

revoke all on public.perfiles_publicos from public;
revoke all on public.perfiles_publicos from anon, authenticated;
grant select on public.perfiles_publicos to anon, authenticated;

comment on view public.perfiles_publicos is
'Perfil público (id, nombre_completo, es_vendedor, telefono solo si mostrar_telefono, ciudad, zona) de cualquier usuario; nunca email. Corre con permisos del dueño para saltar el RLS de usuarios, que solo deja leer la fila propia.';

-- Every signature: only authenticated/service_role, empty search_path.
do $$
declare
  v_firma regprocedure;
begin
  for v_firma in
    select p.oid::regprocedure
    from pg_proc as p
    join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'complete_vendedor_onboarding'
  loop
    execute format('revoke all on function %s from public', v_firma);
    execute format('revoke all on function %s from anon', v_firma);
    execute format('grant execute on function %s to authenticated, service_role', v_firma);
    execute format('alter function %s set search_path = %L', v_firma, '');
  end loop;
end;
$$;
