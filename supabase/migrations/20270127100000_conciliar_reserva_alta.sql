-- Una respuesta incierta no prueba que la escritura haya terminado, aunque pase una hora.
-- CREATE OR REPLACE conserva la firma, el propietario y los permisos de la función.
create or replace function public.reservar_finalizacion_alta(p_usuario_id uuid, p_operacion uuid, p_liberar boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_liberar then
    delete from private.finalizaciones_alta where usuario_id = p_usuario_id and operacion = p_operacion;
    return found;
  end if;
  insert into private.finalizaciones_alta(usuario_id, operacion)
    select id, p_operacion from public.usuarios
    where id = p_usuario_id and nombre_usuario is null
      and public.cuenta_habilitada_recuperacion(p_usuario_id)
    on conflict (usuario_id) do nothing;
  return found;
end;
$$;

-- Las filas anteriores y los clientes sin protocolo de dos fases pueden haber escrito.
alter table private.finalizaciones_alta
  add column escritura_iniciada boolean not null default true,
  add column requiere_soporte boolean not null default true;

create function public.preparar_finalizacion_alta(p_usuario_id uuid, p_operacion uuid, p_iniciar boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_iniciar is false then
    insert into private.finalizaciones_alta(usuario_id, operacion, escritura_iniciada, requiere_soporte)
      select id, p_operacion, false, false from public.usuarios
      where id = p_usuario_id and nombre_usuario is null
        and public.cuenta_habilitada_recuperacion(p_usuario_id)
      on conflict (usuario_id) do nothing;
  elsif p_iniciar is true then
    update private.finalizaciones_alta set escritura_iniciada = true
      where usuario_id = p_usuario_id and operacion = p_operacion and not escritura_iniciada;
  else
    return false;
  end if;
  return found;
end;
$$;
revoke all on function public.preparar_finalizacion_alta(uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.preparar_finalizacion_alta(uuid,uuid,boolean) to service_role;

-- La marca solo controla el mensaje en otra pestaña. Nunca habilita escritura ni liberación.
create function public.marcar_alta_incierta(p_usuario_id uuid, p_operacion uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update private.finalizaciones_alta set requiere_soporte = true
    where usuario_id = p_usuario_id and operacion = p_operacion;
  return found;
end;
$$;
create function public.alta_en_curso(p_usuario_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.cuenta_habilitada_recuperacion(p_usuario_id) and exists (
    select 1 from public.usuarios u left join private.finalizaciones_alta f on f.usuario_id = u.id
    where u.id = p_usuario_id and (u.nombre_usuario is not null or
      (not f.requiere_soporte and f.creada_en > now() - interval '5 minutes'))
  );
$$;
revoke all on function public.marcar_alta_incierta(uuid,uuid), public.alta_en_curso(uuid) from public, anon, authenticated;
grant execute on function public.marcar_alta_incierta(uuid,uuid), public.alta_en_curso(uuid) to service_role;

-- El DELETE y la transición compiten por la misma fila; solo uno puede ganar.
create function private.cancelar_previa_alta(p_usuario_id uuid, p_operacion uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  delete from private.finalizaciones_alta
    where usuario_id = p_usuario_id and operacion = p_operacion and not escritura_iniciada;
  return found;
end;
$$;
revoke all on function private.cancelar_previa_alta(uuid,uuid) from public, anon, authenticated, service_role;
