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
