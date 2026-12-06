-- L4 (T1 review): once chosen, the username cannot be changed or cleared from
-- the app, and complete_vendedor_onboarding is only for signed-in users with a
-- pinned search_path. Re-runnable.

-- Applies to the client roles only (direct own-row UPDATE/upsert under RLS
-- and SECURITY INVOKER functions they call). postgres/service_role keep the
-- ability to correct a username by hand (support/admin).
create or replace function public.usuarios_nombre_usuario_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and old.nombre_usuario is not null
     and new.nombre_usuario is distinct from old.nombre_usuario then
    raise exception 'El usuario no se puede cambiar.';
  end if;

  return new;
end;
$$;

drop trigger if exists usuarios_nombre_usuario_inmutable on public.usuarios;
create trigger usuarios_nombre_usuario_inmutable
  before update of nombre_usuario on public.usuarios
  for each row
  execute function public.usuarios_nombre_usuario_inmutable();

revoke all on function public.usuarios_nombre_usuario_inmutable() from public;
revoke all on function public.usuarios_nombre_usuario_inmutable() from anon, authenticated;

-- complete_vendedor_onboarding: every signature (today only the 4-argument
-- one) is callable only by authenticated/service_role. The body references
-- only public.*, auth.uid() and pg_catalog builtins, so an empty search_path
-- is safe. A username conflict raises 23505 with the message
-- 'Ese usuario ya está en uso.'; a slug conflict keeps the default
-- 'duplicate key value ... "tiendas_slug_key"' message, so the app tells them
-- apart by message.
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
