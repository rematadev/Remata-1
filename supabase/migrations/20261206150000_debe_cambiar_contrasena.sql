-- L3 (seguridad-login T1): forced password change. The login action sets
-- usuarios.debe_cambiar_contrasena (service_role) when the typed password fails
-- the current rule; the middleware sends flagged users to
-- /auth/actualizar-contrasena. Re-runnable.

alter table public.usuarios
  add column if not exists debe_cambiar_contrasena boolean not null default false;

comment on column public.usuarios.debe_cambiar_contrasena is
'true: entró con una contraseña que no cumple la regla actual y tiene que cambiarla. Solo service_role o marcar_contrasena_actualizada() la cambian.';

-- The client roles keep a table-level UPDATE grant (own-row RLS), and a
-- column-level REVOKE does not override a table-level grant, so the column is
-- protected with a trigger instead (same pattern as nombre_usuario). It only
-- applies to direct writes by authenticated/anon (UPDATE or upsert);
-- service_role and the SECURITY DEFINER function below run as other roles.
create or replace function public.usuarios_debe_cambiar_contrasena_protegida()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and new.debe_cambiar_contrasena is distinct from old.debe_cambiar_contrasena then
    raise exception 'debe_cambiar_contrasena solo se cambia al actualizar la contraseña.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists usuarios_debe_cambiar_contrasena_protegida on public.usuarios;
create trigger usuarios_debe_cambiar_contrasena_protegida
  before update of debe_cambiar_contrasena on public.usuarios
  for each row
  execute function public.usuarios_debe_cambiar_contrasena_protegida();

revoke all on function public.usuarios_debe_cambiar_contrasena_protegida() from public;
revoke all on function public.usuarios_debe_cambiar_contrasena_protegida() from anon, authenticated;

-- Called by the app right after a successful password update (actualizar
-- contraseña, nueva contraseña, crear acceso). It cannot check the password
-- itself: the flag routes the user, the password rule is enforced by the app
-- schema and Supabase `password_requirements`.
create or replace function public.marcar_contrasena_actualizada()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Tu sesión ya no está activa.' using errcode = '42501';
  end if;

  update public.usuarios
  set debe_cambiar_contrasena = false
  where id = v_user_id
    and debe_cambiar_contrasena;
end;
$$;

alter function public.marcar_contrasena_actualizada() owner to postgres;

revoke all on function public.marcar_contrasena_actualizada() from public;
revoke all on function public.marcar_contrasena_actualizada() from anon;
grant execute on function public.marcar_contrasena_actualizada() to authenticated, service_role;

comment on function public.marcar_contrasena_actualizada() is
'Limpia usuarios.debe_cambiar_contrasena de auth.uid(). Llamar solo después de cambiar la contraseña.';
