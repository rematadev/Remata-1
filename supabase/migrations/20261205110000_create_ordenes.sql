-- =============================================================================
-- Órdenes + cierre automático de subastas
--
-- finalizar_subastas_vencidas() closes every active auction whose finaliza_en
-- has passed (or only p_subasta_id when given):
--   • winner and reserve met  → one order (price is binding), product reservado
--   • no bids / reserve unmet → no order, ganador_id cleared, product borrador
-- It is idempotent: it only touches auctions still in estado 'activa', and
-- ordenes.subasta_id is unique. It runs every minute via pg_cron and the app
-- also calls it when a subasta or orden page is opened.
-- =============================================================================

do $$ begin
  create type public.estado_orden as enum (
    'pendiente_coordinacion',
    'coordinando',
    'pago_pendiente',
    'pago_confirmado',
    'en_camino',
    'entregado',
    'completada',
    'cancelada'
  );
exception when duplicate_object then null;
end $$;

create table if not exists public.ordenes (
  id uuid primary key default extensions.gen_random_uuid(),
  subasta_id uuid not null references public.subastas (id) on delete restrict,
  producto_id uuid not null references public.productos (id) on delete restrict,
  vendedor_id uuid not null references public.usuarios (id) on delete restrict,
  comprador_id uuid not null references public.usuarios (id) on delete restrict,
  monto numeric(12, 2) not null,
  comision numeric(12, 2) not null,
  moneda text not null default 'BOB',
  estado public.estado_orden not null default 'pendiente_coordinacion',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint ordenes_subasta_key unique (subasta_id),
  constraint ordenes_monto_chk check (monto >= 1),
  constraint ordenes_comision_chk check (comision >= 0),
  constraint ordenes_partes_chk check (vendedor_id <> comprador_id)
);

create index if not exists ordenes_vendedor_id_idx on public.ordenes (vendedor_id);
create index if not exists ordenes_comprador_id_idx on public.ordenes (comprador_id);

drop trigger if exists set_ordenes_updated_at on public.ordenes;
create trigger set_ordenes_updated_at
before update on public.ordenes
for each row
execute function public.set_updated_at();

-- Only the two parties can read an order. Writes go through SECURITY DEFINER
-- functions only (no insert/update/delete policies).
alter table public.ordenes enable row level security;
drop policy if exists "ordenes_select_partes" on public.ordenes;
create policy "ordenes_select_partes" on public.ordenes
  for select using (auth.uid() = comprador_id or auth.uid() = vendedor_id);

-- Remata commission: 7% of the final price, minimum Bs 5.
create or replace function public.calcular_comision(p_monto numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select greatest(round(p_monto * 0.07, 2), 5.00)::numeric(12, 2);
$$;

create or replace function public.finalizar_subastas_vencidas(p_subasta_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subasta record;
  v_cerradas integer := 0;
  v_tiene_ganador boolean;
begin
  -- FOR UPDATE serializes with procesar_puja: a bid that extended finaliza_en
  -- makes the row fail the re-checked WHERE and it is skipped.
  for v_subasta in
    select *
      from public.subastas
     where estado = 'activa'
       and finaliza_en <= now()
       and (p_subasta_id is null or id = p_subasta_id)
     order by finaliza_en
       for update
  loop
    v_tiene_ganador := v_subasta.ganador_id is not null
      and v_subasta.total_pujas > 0
      and (v_subasta.precio_reserva is null or v_subasta.precio_actual >= v_subasta.precio_reserva);

    if v_tiene_ganador then
      insert into public.ordenes (subasta_id, producto_id, vendedor_id, comprador_id, monto, comision, moneda)
      values (
        v_subasta.id,
        v_subasta.producto_id,
        v_subasta.vendedor_id,
        v_subasta.ganador_id,
        v_subasta.precio_actual,
        public.calcular_comision(v_subasta.precio_actual),
        v_subasta.moneda
      )
      on conflict (subasta_id) do nothing;

      update public.productos set estado = 'reservado' where id = v_subasta.producto_id;

      update public.subastas
         set estado = 'finalizada',
             finalizada_real_en = now()
       where id = v_subasta.id;
    else
      update public.productos set estado = 'borrador' where id = v_subasta.producto_id;

      update public.subastas
         set estado = 'finalizada',
             finalizada_real_en = now(),
             ganador_id = null
       where id = v_subasta.id;
    end if;

    v_cerradas := v_cerradas + 1;
  end loop;

  return v_cerradas;
end;
$$;

revoke all on function public.finalizar_subastas_vencidas(uuid) from public;
grant execute on function public.finalizar_subastas_vencidas(uuid) to anon, authenticated;

comment on function public.finalizar_subastas_vencidas(uuid) is
'Cierra subastas activas vencidas (todas o solo p_subasta_id). Crea la orden si hay ganador y se alcanzó la reserva; si no, el producto vuelve a borrador. Idempotente.';

-- Every minute. On hosted Supabase pg_cron must be enabled in
-- Database → Extensions if this statement is not allowed.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'finalizar-subastas-vencidas',
  '* * * * *',
  $$select public.finalizar_subastas_vencidas()$$
);

alter publication supabase_realtime add table public.ordenes;
