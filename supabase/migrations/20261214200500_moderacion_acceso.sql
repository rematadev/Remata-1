-- Every check is against the live restriction record, not a role in the JWT.
create function public.mi_cuenta_remata_habilitada() returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and not exists (
    select 1 from moderacion.cuentas where usuario_id = (select auth.uid())
  );
$$;
revoke execute on function public.mi_cuenta_remata_habilitada() from public, anon, authenticated, service_role;
grant execute on function public.mi_cuenta_remata_habilitada() to anon, authenticated, service_role;

-- Restrictive, not permissive: these policies cannot grant access on their own.
do $$
declare
  v_tabla text;
begin
  foreach v_tabla in array array[
    'usuarios', 'tiendas', 'categorias', 'subcategorias', 'productos', 'subastas',
    'pujas', 'calificaciones', 'ordenes', 'coordinacion_entrega'
  ] loop
    execute format(
      'create policy cuenta_remata_habilitada on public.%I as restrictive for all to authenticated using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()))',
      v_tabla
    );
  end loop;
end;
$$;

-- This owner-rights view deliberately preserves access to counterparty metadata.
-- Gate the caller without filtering the counterparty who owns the profile.
create or replace view public.perfiles_publicos with (security_invoker = false) as
select u.id, u.nombre_completo, u.es_vendedor,
       case when u.mostrar_telefono then u.telefono end as telefono, u.ciudad, u.zona
from public.usuarios as u
where (select auth.uid()) is null or (select public.mi_cuenta_remata_habilitada());

-- Mutating SECURITY DEFINER routines have their own authorization and bypass RLS.
-- Keep their existing implementation and public error contract for allowed users.
alter function public.procesar_puja(uuid, uuid, numeric) set schema moderacion;
alter function public.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz) set schema moderacion;
alter function public.confirmar_entrega(uuid, integer) set schema moderacion;
revoke execute on function moderacion.procesar_puja(uuid, uuid, numeric) from public, anon, authenticated, service_role;
revoke execute on function moderacion.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz) from public, anon, authenticated, service_role;
revoke execute on function moderacion.confirmar_entrega(uuid, integer) from public, anon, authenticated, service_role;

-- Lock in the same order as the closer: moderation first, auction/order second.
create function moderacion.puede_actuar() returns boolean
language plpgsql set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  return (select auth.uid()) is null or public.mi_cuenta_remata_habilitada();
end;
$$;
revoke execute on function moderacion.puede_actuar() from public, anon, authenticated, service_role;

create function public.procesar_puja(p_subasta_id uuid, p_comprador_id uuid, p_monto numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.puede_actuar() then
    return jsonb_build_object('ok', false, 'error', 'Tu cuenta está suspendida.');
  end if;
  return moderacion.procesar_puja(p_subasta_id, p_comprador_id, p_monto);
end;
$$;

create function public.proponer_entrega(
  p_orden_id uuid, p_modalidad public.modalidad_entrega, p_direccion text, p_horario timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.puede_actuar() then
    return jsonb_build_object('ok', false, 'error', 'Tu cuenta está suspendida.');
  end if;
  return moderacion.proponer_entrega(p_orden_id, p_modalidad, p_direccion, p_horario);
end;
$$;

create function public.confirmar_entrega(p_orden_id uuid, p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.puede_actuar() then
    return jsonb_build_object('ok', false, 'error', 'Tu cuenta está suspendida.');
  end if;
  return moderacion.confirmar_entrega(p_orden_id, p_revision);
end;
$$;

revoke execute on function public.procesar_puja(uuid, uuid, numeric) from public, anon, authenticated, service_role;
revoke execute on function public.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz) from public, anon, authenticated, service_role;
revoke execute on function public.confirmar_entrega(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.procesar_puja(uuid, uuid, numeric) to authenticated, service_role;
grant execute on function public.proponer_entrega(uuid, public.modalidad_entrega, text, timestamptz) to authenticated, service_role;
grant execute on function public.confirmar_entrega(uuid, integer) to authenticated, service_role;
