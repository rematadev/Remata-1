-- La base aceptaba calificaciones de cualquier cuenta a cualquier persona, sin una compra de por medio.
-- orden_id es texto con el id de la subasta: solo vale escrito igual, para que el índice único frene repetidas.
create function moderacion.puede_calificar(p_orden_id text, p_destinatario_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.subastas s
     where s.id::text = p_orden_id
       and s.estado = 'finalizada'
       and s.ganador_id = (select auth.uid())
       and s.vendedor_id = p_destinatario_id);
$$;
revoke all on function moderacion.puede_calificar(text, uuid) from public, anon, authenticated, service_role;
grant execute on function moderacion.puede_calificar(text, uuid) to authenticated;

alter policy calificaciones_insert_autor on public.calificaciones to authenticated
  with check ((select auth.uid()) = autor_id
    and moderacion.puede_calificar(orden_id, destinatario_id)
    and not moderacion.cancelada_sin_pago(orden_id));
