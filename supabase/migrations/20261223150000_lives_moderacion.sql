-- Restringir una cuenta cierra su live y sus reservas. El nombre del trigger ordena antes de
-- pausar_ventas, para que las subastas ya estén reanudadas cuando la moderación las pausa.
create function moderacion.cerrar_lives() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.cerrar_reserva(
    r.id,
    (case when r.vence_en <= clock_timestamp() then 'vencida'
          when r.vendedor_id = new.usuario_id then 'cancelada'
          else 'liberada' end)::public.estado_reserva_live)
  from public.live_reservas r
  where r.estado = 'abierta' and new.usuario_id in (r.vendedor_id, r.comprador_id);

  update public.lives set estado = 'finalizado', finalizado_en = clock_timestamp()
   where vendedor_id = new.usuario_id and estado <> 'finalizado';
  return new;
end;
$$;
revoke all on function moderacion.cerrar_lives() from public, anon, authenticated, service_role;
create trigger cerrar_lives after insert or update of estado on moderacion.cuentas
for each row execute function moderacion.cerrar_lives();
