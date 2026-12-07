-- S3 (seguridad-login T2c): liberar solo la reserva de este request.
-- When the password matched but the phone is not confirmed, or the login hit a
-- temporary failure (phone lookup error, GoTrue 5xx), the app releases the
-- attempt it reserved with reservar_intento_login. Deleting by id (not by
-- username, like limpiar_intentos_login) keeps the failures of concurrent
-- requests for the same username. An unknown or null id deletes nothing.
-- Re-runnable.

create or replace function public.liberar_intento_login(p_id bigint)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.intentos_login where id = p_id;
$$;

alter function public.liberar_intento_login(bigint) owner to postgres;

revoke all on function public.liberar_intento_login(bigint) from public, anon, authenticated;
grant execute on function public.liberar_intento_login(bigint) to service_role;

comment on function public.liberar_intento_login(bigint) is
'Solo service_role: borra exactamente el intento reservado con ese id (reservar_intento_login) cuando no debe contar: contraseña correcta con celular sin confirmar, o falla temporal. No toca los demás intentos del usuario.';
