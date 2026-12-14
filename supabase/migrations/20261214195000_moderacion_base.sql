create schema moderacion;
revoke all on schema moderacion from public, anon, authenticated, service_role;

create table moderacion.administradores (
  usuario_id uuid primary key references auth.users (id),
  creado_en timestamptz not null default now()
);

create table moderacion.cuentas (
  usuario_id uuid primary key references auth.users (id),
  estado text not null check (estado in ('en_revision', 'baneada')),
  actualizado_en timestamptz not null default now()
);

create table moderacion.eventos (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  objetivo_id uuid not null,
  objetivo_tipo text not null check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta')),
  accion text not null check (char_length(btrim(accion)) between 1 and 64),
  motivo text not null check (char_length(btrim(motivo)) between 1 and 500),
  creado_en timestamptz not null default now()
);

alter table moderacion.administradores enable row level security;
alter table moderacion.cuentas enable row level security;
alter table moderacion.eventos enable row level security;
revoke all on all tables in schema moderacion from public, anon, authenticated, service_role;
revoke all on all sequences in schema moderacion from public, anon, authenticated, service_role;

-- A server-minted user identity is necessary, but the live database state grants access.
-- No client can self-enroll; bootstrap is a separate, privileged operation.
create function public.es_admin_remata() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from moderacion.administradores as admin
    where admin.usuario_id = (select auth.uid())
      and not exists (
        select 1 from moderacion.cuentas as cuenta where cuenta.usuario_id = admin.usuario_id
      )
  );
$$;

revoke execute on function public.es_admin_remata() from public, anon, authenticated, service_role;
grant execute on function public.es_admin_remata() to authenticated;
