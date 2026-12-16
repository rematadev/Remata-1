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
  v_restriccion text;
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
            select estado into v_restriccion from moderacion.cuentas
             where usuario_id in (v_revision.comprador_id, v_revision.vendedor_id)
             order by (estado = 'baneada') desc limit 1;

            if v_restriccion = 'en_revision' then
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

            if v_restriccion = 'baneada' then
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
'Cierra subastas activas vencidas (todas o solo p_subasta_id). Sin restricción, crea la orden al precio ganador si se alcanzó la reserva. Si el ganador o el vendedor está en revisión, congela el resultado sin crear una orden; un baneo confirmado archiva la subasta. Idempotente. Cada subasta se cierra aislada: si una falla queda activa y se reporta con WARNING; las bloqueadas por otra transacción se saltean (SKIP LOCKED).';
