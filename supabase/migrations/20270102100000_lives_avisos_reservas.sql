-- Avisos para el vendedor y quienes moderan: alguien compró, avisó que pagó o ya no lo quiere.
-- Va en una tabla propia porque los moderadores no leen live_reservas: acá no hay teléfono ni id del comprador.
create table public.live_avisos (
  id uuid primary key default extensions.gen_random_uuid(),
  live_id uuid not null references public.lives(id) on delete cascade,
  vendedor_id uuid not null,
  reserva_id uuid not null references public.live_reservas(id) on delete cascade,
  tipo text not null check (tipo in ('compra', 'pago', 'cancelacion')),
  titulo text not null,
  comprador_nombre text,
  precio numeric(12,2) not null,
  moneda text not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (reserva_id, tipo)
);
create index live_avisos_live_idx on public.live_avisos (live_id, created_at desc);
create index live_avisos_vendedor_idx on public.live_avisos (vendedor_id, created_at desc);

alter table public.live_avisos enable row level security;
revoke all on public.live_avisos from public, anon, authenticated, service_role;
grant select on public.live_avisos to authenticated;
create policy live_avisos_select on public.live_avisos for select to authenticated
  using (moderacion.es_dueno_live(live_id) or moderacion.permiso_live(live_id, 'cualquiera'));

create function moderacion.avisar_reserva_live() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_tipo text;
begin
  if tg_op = 'INSERT' then
    v_tipo := 'compra';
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
revoke all on function moderacion.avisar_reserva_live() from public, anon, authenticated, service_role;

create trigger live_reservas_avisar after insert or update of estado, pago_reportado_en on public.live_reservas
  for each row execute function moderacion.avisar_reserva_live();

alter publication supabase_realtime add table public.live_avisos;
