-- Cuando el pago con QR cierra la venta, se le avisa a quien vende y a quienes ayudan: nadie la marcó a mano.
-- Vale también para un pago tardío, que vende una reserva ya vencida o soltada.
alter table public.live_avisos drop constraint live_avisos_tipo_check;
alter table public.live_avisos add constraint live_avisos_tipo_check
  check (tipo in ('compra', 'pago', 'cancelacion', 'venta', 'pago_qr'));

create or replace function moderacion.avisar_reserva_live() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_tipo text;
begin
  if tg_op = 'INSERT' then
    v_tipo := 'compra';
  elsif new.estado = 'pagada' and old.estado <> 'pagada' then
    -- `acreditar_pago` marca el pago antes de cerrar la venta.
    v_tipo := case when exists (select 1 from public.pagos where live_reserva_id = new.id and estado = 'pagado')
      then 'pago_qr' else 'venta' end;
  elsif new.estado = 'liberada' and old.estado = 'abierta' then
    v_tipo := 'cancelacion';
  elsif new.pago_reportado_en is not null and old.pago_reportado_en is null then
    v_tipo := 'pago';
  else
    return null;
  end if;
  insert into public.live_avisos(live_id, vendedor_id, reserva_id, tipo, titulo, comprador_nombre, precio, moneda)
  select new.live_id, new.vendedor_id, new.id, v_tipo, p.titulo, moderacion.nombre_corto(new.comprador_id), new.precio, new.moneda
    from public.productos p where p.id = new.producto_id
  on conflict (reserva_id, tipo) do nothing;
  return null;
end;
$$;
