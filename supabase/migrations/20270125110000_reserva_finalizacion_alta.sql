-- Auth y PostgREST usan transacciones distintas. Una reserva por cuenta cubre ambas.
create table private.finalizaciones_alta (
  usuario_id uuid primary key references auth.users(id) on delete cascade,
  operacion uuid not null,
  creada_en timestamptz not null default now()
);
revoke all on private.finalizaciones_alta from public, anon, authenticated, service_role;

create function public.reservar_finalizacion_alta(p_usuario_id uuid, p_operacion uuid, p_liberar boolean)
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
    -- Pasada una hora ya no puede haber una escritura en curso: otra solicitud toma la reserva.
    on conflict (usuario_id) do update set operacion = excluded.operacion, creada_en = now()
      where finalizaciones_alta.creada_en < now() - interval '1 hour';
  return found;
end;
$$;
revoke all on function public.reservar_finalizacion_alta(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.reservar_finalizacion_alta(uuid, uuid, boolean) to service_role;
