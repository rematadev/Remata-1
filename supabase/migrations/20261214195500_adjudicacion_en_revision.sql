-- Freeze the winning terms while moderation prevents settling an expired auction.
create table moderacion.resultados_en_revision (
  subasta_id uuid primary key references public.subastas(id),
  producto_id uuid not null,
  vendedor_id uuid not null,
  comprador_id uuid not null,
  monto numeric(12, 2) not null,
  moneda text not null,
  creado_en timestamptz not null default now(),
  resuelto_en timestamptz
);
alter table moderacion.resultados_en_revision enable row level security;
revoke all on table moderacion.resultados_en_revision from public, anon, authenticated, service_role;

-- Account status writers lock before changing any row. The closer takes the
-- shared form before taking auction row locks; never acquire it in reverse order.
create function moderacion.bloquear_cambios_de_cuenta() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  return null;
end;
$$;
revoke execute on function moderacion.bloquear_cambios_de_cuenta() from public, anon, authenticated, service_role;
create trigger bloquear_cambios_de_cuenta
before insert or update or delete on moderacion.cuentas
for each statement execute function moderacion.bloquear_cambios_de_cuenta();

create or replace function public.finalizar_subastas_vencidas(p_subasta_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidato_id uuid;
  v_subasta public.subastas%rowtype;
  v_cerradas integer := 0;
  v_tiene_ganador boolean;
  v_revision moderacion.resultados_en_revision%rowtype;
  v_estado_comprador text;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  -- Candidates are read without locks; each one is locked and re-validated
  -- inside its own subtransaction below.
  for v_candidato_id in
    select id
      from public.subastas
     where estado = 'activa'
       and finaliza_en <= now()
       and (p_subasta_id is null or id = p_subasta_id)
     order by finaliza_en
  loop
    begin
      -- Re-check after locking: a concurrent run may have closed it, or a bid
      -- may have extended finaliza_en. Rows locked elsewhere are skipped.
      select *
        into v_subasta
        from public.subastas
       where id = v_candidato_id
         and estado = 'activa'
         and finaliza_en <= now()
         for update skip locked;

      if found then
        select * into v_revision from moderacion.resultados_en_revision
         where subasta_id = v_subasta.id and resuelto_en is null;

        v_tiene_ganador := v_revision.comprador_id is not null or (
          v_subasta.ganador_id is not null and v_subasta.total_pujas > 0
          and (v_subasta.precio_reserva is null or v_subasta.precio_actual >= v_subasta.precio_reserva)
        );

        if v_tiene_ganador then
          if v_revision.comprador_id is null then
            v_revision.producto_id := v_subasta.producto_id;
            v_revision.vendedor_id := v_subasta.vendedor_id;
            v_revision.comprador_id := v_subasta.ganador_id;
            v_revision.monto := v_subasta.precio_actual;
            v_revision.moneda := v_subasta.moneda;
          end if;

          -- A legacy row with an already-created order is never re-adjudicated.
          if not exists (select 1 from public.ordenes where subasta_id = v_subasta.id) then
            select estado into v_estado_comprador from moderacion.cuentas
             where usuario_id = v_revision.comprador_id;

            if v_estado_comprador = 'en_revision' then
              insert into moderacion.resultados_en_revision
                (subasta_id, producto_id, vendedor_id, comprador_id, monto, moneda)
              values (v_subasta.id, v_revision.producto_id, v_revision.vendedor_id,
                      v_revision.comprador_id, v_revision.monto, v_revision.moneda)
              on conflict (subasta_id) do nothing;
              if found then
                -- A bidder with an older snapshot must not lock the pre-hold row.
                update public.subastas set updated_at = now() where id = v_subasta.id;
              end if;
              continue;
            end if;

            if v_estado_comprador = 'baneada' then
              update public.productos set estado = 'archivado' where id = v_revision.producto_id;
              update public.subastas set estado = 'cancelada', finalizada_real_en = now()
               where id = v_subasta.id;
              update moderacion.resultados_en_revision set resuelto_en = now()
               where subasta_id = v_subasta.id and resuelto_en is null;
              v_cerradas := v_cerradas + 1;
              continue;
            end if;
          end if;

          insert into public.ordenes (subasta_id, producto_id, vendedor_id, comprador_id, monto, comision, moneda)
          values (
            v_subasta.id, v_revision.producto_id, v_revision.vendedor_id,
            v_revision.comprador_id, v_revision.monto, public.calcular_comision(v_revision.monto), v_revision.moneda
          )
          on conflict (subasta_id) do nothing;

          update moderacion.resultados_en_revision set resuelto_en = now()
           where subasta_id = v_subasta.id and resuelto_en is null;
          update public.productos set estado = 'reservado' where id = v_revision.producto_id;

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

        -- Last statement of the block: only reached when everything succeeded.
        v_cerradas := v_cerradas + 1;
      end if;
    exception when others then
      raise warning 'finalizar_subastas_vencidas: subasta % no se pudo cerrar: % (SQLSTATE %)',
        v_candidato_id, sqlerrm, sqlstate;
    end;
  end loop;

  return v_cerradas;
end;
$$;

revoke all on function public.finalizar_subastas_vencidas(uuid) from public;
grant execute on function public.finalizar_subastas_vencidas(uuid) to anon, authenticated;

comment on function public.finalizar_subastas_vencidas(uuid) is
'Cierra subastas activas vencidas (todas o solo p_subasta_id). Sin restricción, crea la orden al precio ganador si se alcanzó la reserva. Si el ganador está en revisión, congela el resultado sin crear una orden; un baneo confirmado archiva la subasta. Idempotente. Cada subasta se cierra aislada: si una falla queda activa y se reporta con WARNING; las bloqueadas por otra transacción se saltean (SKIP LOCKED).';

-- Bids and holds serialize on the auction row; a hold closes bidding independently of the clock.
create or replace function public.procesar_puja(
  p_subasta_id uuid,
  p_comprador_id uuid,
  p_monto numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subasta record;
  v_puja_id uuid;
  v_nueva_finaliza_en timestamptz;
  v_extendio boolean := false;
begin
  if auth.uid() is null or p_comprador_id is distinct from auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'No podés pujar en nombre de otro usuario.');
  end if;

  -- Exclusive lock: serializes concurrent bids and auction closing.
  select *
    into v_subasta
    from public.subastas
   where id = p_subasta_id
     for update;

  if v_subasta is null then
    return jsonb_build_object('ok', false, 'error', 'Subasta no encontrada.');
  end if;

  if v_subasta.estado != 'activa' or exists (
    select 1 from moderacion.resultados_en_revision
    where subasta_id = p_subasta_id and resuelto_en is null
  ) then
    return jsonb_build_object('ok', false, 'error', 'Esta subasta no está activa.');
  end if;

  if now() > v_subasta.finaliza_en then
    return jsonb_build_object('ok', false, 'error', 'Esta subasta ya terminó.');
  end if;

  if p_comprador_id = v_subasta.vendedor_id then
    return jsonb_build_object('ok', false, 'error', 'No podés pujar en tu propia subasta.');
  end if;

  if p_monto < (v_subasta.precio_actual + v_subasta.incremento_minimo) then
    return jsonb_build_object(
      'ok', false,
      'error', format(
        'Tu puja debe ser al menos Bs %s (precio actual %s + incremento mínimo %s).',
        (v_subasta.precio_actual + v_subasta.incremento_minimo)::text,
        v_subasta.precio_actual::text,
        v_subasta.incremento_minimo::text
      )
    );
  end if;

  insert into public.pujas (subasta_id, comprador_id, monto)
  values (p_subasta_id, p_comprador_id, p_monto)
  returning id into v_puja_id;

  -- Bid in the last 2 minutes: extend the timer to now() + 2 minutes.
  v_nueva_finaliza_en := v_subasta.finaliza_en;

  if (v_subasta.finaliza_en - now()) < interval '2 minutes' then
    v_nueva_finaliza_en := now() + interval '2 minutes';
    v_extendio := true;
  end if;

  update public.subastas
     set precio_actual = p_monto,
         total_pujas = total_pujas + 1,
         ganador_id = p_comprador_id,
         finaliza_en = v_nueva_finaliza_en
   where id = p_subasta_id;

  return jsonb_build_object(
    'ok', true,
    'puja_id', v_puja_id,
    'precio_actual', p_monto,
    'finaliza_en', v_nueva_finaliza_en,
    'timer_extendido', v_extendio
  );
end;
$$;

revoke all on function public.procesar_puja(uuid, uuid, numeric) from public, anon;
grant execute on function public.procesar_puja(uuid, uuid, numeric) to authenticated;

comment on function public.procesar_puja(uuid, uuid, numeric) is
'Procesa una puja atómicamente como el usuario autenticado: valida reglas de negocio, inserta la puja, actualiza precio/ganador y extiende el timer si es último minuto.';
