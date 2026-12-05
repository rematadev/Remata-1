-- RLS policies for usuarios and tiendas.
-- 20260410180000_seed_demo_subastas.sql enables RLS on both tables but no
-- migration created policies, so nobody could read sellers (empty feed) or
-- create/update their own profile. Re-runnable.

alter table public.usuarios enable row level security;
alter table public.tiendas enable row level security;

-- usuarios: each user reads and writes only their own row (telefono is private).
drop policy if exists usuarios_select_propio on public.usuarios;
create policy usuarios_select_propio on public.usuarios
  for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists usuarios_insert_propio on public.usuarios;
create policy usuarios_insert_propio on public.usuarios
  for insert to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists usuarios_update_propio on public.usuarios;
create policy usuarios_update_propio on public.usuarios
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- tiendas: public catalog; only the owner creates or edits their tienda.
drop policy if exists tiendas_select_publico on public.tiendas;
create policy tiendas_select_publico on public.tiendas
  for select to anon, authenticated
  using (true);

drop policy if exists tiendas_insert_propia on public.tiendas;
create policy tiendas_insert_propia on public.tiendas
  for insert to authenticated
  with check ((select auth.uid()) = usuario_id);

drop policy if exists tiendas_update_propia on public.tiendas;
create policy tiendas_update_propia on public.tiendas
  for update to authenticated
  using ((select auth.uid()) = usuario_id)
  with check ((select auth.uid()) = usuario_id);

-- complete_vendedor_onboarding: same behavior (SECURITY INVOKER, so it runs
-- under the policies above). Fix: the OUT column usuario_id made
-- `on conflict (usuario_id)` ambiguous and every call failed; conflict targets
-- now name the constraints.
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
  on conflict on constraint usuarios_pkey do update
  set telefono = excluded.telefono,
      nombre_completo = excluded.nombre_completo,
      es_vendedor = true;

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

comment on function public.complete_vendedor_onboarding(text, text, text) is
'Completa en una sola transaccion el alta de usuario vendedor y su tienda asociada usando auth.uid().';

-- Public profile of any user without private data (no telefono).
-- usuarios RLS only exposes a user's own row, but the feed, auction detail,
-- tiendas and bid history need other users' names. This view is intentionally
-- not security_invoker: it runs as its owner (postgres, owner of usuarios) so
-- it reads every row regardless of usuarios RLS, and it only selects public
-- columns.
create or replace view public.perfiles_publicos
with (security_invoker = false)
as
select u.id, u.nombre_completo, u.es_vendedor
from public.usuarios as u;

alter view public.perfiles_publicos owner to postgres;

revoke all on public.perfiles_publicos from public;
revoke all on public.perfiles_publicos from anon, authenticated;
grant select on public.perfiles_publicos to anon, authenticated;

comment on view public.perfiles_publicos is
'Perfil público (id, nombre_completo, es_vendedor) de cualquier usuario, sin telefono. Corre con permisos del dueño para saltar el RLS de usuarios, que solo deja leer la fila propia.';
