create extension if not exists pgcrypto with schema extensions;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.usuarios (
  id uuid primary key references auth.users (id) on delete cascade,
  telefono text not null,
  nombre_completo text not null,
  es_vendedor boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint usuarios_telefono_formato_chk check (telefono ~ '^[67][0-9]{7}$'),
  constraint usuarios_nombre_completo_chk check (char_length(btrim(nombre_completo)) between 3 and 80)
);

create table if not exists public.tiendas (
  id uuid primary key default extensions.gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  slug text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tiendas_usuario_id_key unique (usuario_id),
  constraint tiendas_slug_key unique (slug),
  constraint tiendas_slug_formato_chk check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint tiendas_slug_largo_chk check (char_length(slug) between 3 and 24)
);

create trigger set_usuarios_updated_at
before update on public.usuarios
for each row
execute function public.set_updated_at();

create trigger set_tiendas_updated_at
before update on public.tiendas
for each row
execute function public.set_updated_at();

create or replace function public.complete_vendedor_onboarding(
  p_nombre_completo text,
  p_telefono text,
  p_store_slug text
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
begin
  p_nombre_completo := btrim(coalesce(p_nombre_completo, ''));
  p_telefono := btrim(coalesce(p_telefono, ''));
  p_store_slug := lower(btrim(coalesce(p_store_slug, '')));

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

  insert into public.usuarios (id, telefono, nombre_completo, es_vendedor)
  values (v_user_id, p_telefono, p_nombre_completo, true)
  on conflict (id) do update
  set telefono = excluded.telefono,
      nombre_completo = excluded.nombre_completo,
      es_vendedor = true;

  insert into public.tiendas (usuario_id, slug)
  values (v_user_id, p_store_slug)
  on conflict (usuario_id) do update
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

comment on function public.complete_vendedor_onboarding(text, text, text) is
'Completa en una sola transaccion el alta de usuario vendedor y su tienda asociada usando auth.uid().';
