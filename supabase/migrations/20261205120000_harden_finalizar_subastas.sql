-- =============================================================================
-- Harden finalizar_subastas_vencidas()
--
-- Same signature, grants and semantics as 20261205110000_create_ordenes.sql,
-- plus:
--   • per-auction error isolation: each auction is closed in its own
--     subtransaction; one that fails (e.g. ordenes_partes_chk) is rolled back,
--     stays 'activa', is reported with RAISE WARNING and is not counted.
--   • FOR UPDATE SKIP LOCKED: page-load callers never wait on rows locked by
--     the cron batch or an in-flight procesar_puja; a locked auction is left
--     for the next run.
-- Re-runnable: only create or replace / revoke / grant / comment.
-- =============================================================================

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
begin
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
'Cierra subastas activas vencidas (todas o solo p_subasta_id). Crea la orden si hay ganador y se alcanzó la reserva; si no, el producto vuelve a borrador. Idempotente. Cada subasta se cierra aislada: si una falla queda activa y se reporta con WARNING; las bloqueadas por otra transacción se saltean (SKIP LOCKED).';
