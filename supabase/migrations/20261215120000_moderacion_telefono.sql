-- Login and recovery must not distinguish restricted users from unknown users.
create or replace function public.telefono_de_usuario(p_nombre_usuario text)
returns text
language sql stable security definer set search_path = ''
as $$
  select a.phone::text
  from public.usuarios as u
  join auth.users as a on a.id = u.id
  where u.nombre_usuario = lower(btrim(p_nombre_usuario))
    and not exists (
      select 1 from moderacion.cuentas as c where c.usuario_id = u.id
    )
$$;

revoke all on function public.telefono_de_usuario(text) from public, anon, authenticated;
grant execute on function public.telefono_de_usuario(text) to service_role;
