-- Cierres con falla: se anotan, se reintentan cada vez más espaciados y cada vuelta tiene tope.
create table moderacion.cierres_fallidos (
  subasta_id uuid primary key references public.subastas(id) on delete cascade,
  sqlstate text not null,
  restriccion text,
  intentos integer not null,
  ultimo_intento_en timestamptz not null,
  proximo_intento_en timestamptz not null
);
alter table moderacion.cierres_fallidos enable row level security;
revoke all on moderacion.cierres_fallidos from public, anon, authenticated, service_role;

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
  v_fallidas integer := 0;
  v_codigo text;
  v_constraint text;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  -- Candidates are read without locks; each one is locked and re-validated
  -- inside its own subtransaction below.
  for v_candidato_id in
    select s.id
      from public.subastas s
      left join moderacion.cierres_fallidos c on c.subasta_id = s.id
     where s.estado = 'activa'
       and s.finaliza_en <= now()
       and (p_subasta_id is null or s.id = p_subasta_id)
       and (c.subasta_id is null or c.proximo_intento_en <= now())
     -- Primero las que nunca fallaron: los reintentos usan el lugar que sobra.
     order by (c.subasta_id is not null), c.proximo_intento_en, s.finaliza_en
  loop
    -- El tope cuenta intentos reales; las retenidas y las bloqueadas no ocupan lugar.
    exit when v_cerradas + v_fallidas >= 200;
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

      -- Otra vuelta pudo anotar una falla después de leer las candidatas.
      if found and not exists (select 1 from moderacion.cierres_fallidos
                                where subasta_id = v_candidato_id and proximo_intento_en > now()) then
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
              delete from moderacion.cierres_fallidos where subasta_id = v_subasta.id;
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
      v_fallidas := v_fallidas + 1;
      v_codigo := sqlstate;
      get stacked diagnostics v_constraint = constraint_name;
      begin
        -- El rollback soltó la fila: se vuelve a tomar para no anotar una que otra vuelta ya resolvió.
        perform 1 from public.subastas
         where id = v_candidato_id and estado = 'activa' and finaliza_en <= now()
           for update skip locked;
        if found then
          insert into moderacion.cierres_fallidos as c
            (subasta_id, sqlstate, restriccion, intentos, ultimo_intento_en, proximo_intento_en)
          values (v_candidato_id, v_codigo, nullif(v_constraint, ''), 1, now(), now() + interval '1 minute')
          on conflict (subasta_id) do update
            set sqlstate = excluded.sqlstate,
                restriccion = excluded.restriccion,
                intentos = c.intentos + 1,
                ultimo_intento_en = now(),
                proximo_intento_en = now() + case c.intentos
                  when 1 then interval '5 minutes'
                  when 2 then interval '15 minutes'
                  else interval '60 minutes' end
          where c.proximo_intento_en <= now();
        end if;
      exception when others then
        raise warning 'finalizar_subastas_vencidas: no se pudo anotar la falla de % (SQLSTATE %)',
          v_candidato_id, sqlstate;
      end;
    end;
  end loop;

  return v_cerradas;
end;
$$;

comment on function public.finalizar_subastas_vencidas(uuid) is
'Cierra subastas activas vencidas (todas o solo p_subasta_id), hasta 200 intentos por vuelta. Sin restricción, crea la orden al precio ganador si se alcanzó la reserva. Si el ganador o el vendedor está en revisión, congela el resultado sin crear una orden; un baneo confirmado archiva la subasta. Idempotente. Cada subasta se cierra aislada: si una falla queda activa, se anota en moderacion.cierres_fallidos y se reintenta a los 1, 5, 15 y 60 minutos y después cada hora; las bloqueadas por otra transacción se saltean (SKIP LOCKED).';

-- La anotación sobra cuando la subasta deja de estar pendiente, por el camino que sea.
create function moderacion.olvidar_cierre_fallido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from moderacion.cierres_fallidos where subasta_id = new.id;
  return null;
end;
$$;
revoke all on function moderacion.olvidar_cierre_fallido() from public, anon, authenticated, service_role;

create trigger olvidar_cierre_fallido
after update of estado, finaliza_en on public.subastas
for each row when (new.estado <> 'activa' or new.finaliza_en > now())
execute function moderacion.olvidar_cierre_fallido();

create function public.listar_cierres_fallidos_admin() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin_remata() then
    return jsonb_build_object('ok', false, 'error', 'No autorizado.');
  end if;
  return jsonb_build_object('ok', true, 'cierres', coalesce((
    select jsonb_agg(to_jsonb(f) order by f.intentos desc, f.ultimo_intento_en desc, f.subasta_id)
      from (
        select c.subasta_id, p.titulo, c.sqlstate as codigo, c.restriccion,
               c.intentos, c.ultimo_intento_en, c.proximo_intento_en
          from moderacion.cierres_fallidos c
          join public.subastas s on s.id = c.subasta_id
          join public.productos p on p.id = s.producto_id
         order by c.intentos desc, c.ultimo_intento_en desc, c.subasta_id
         limit 100
      ) f
  ), '[]'::jsonb));
end;
$$;
revoke all on function public.listar_cierres_fallidos_admin() from public, anon, authenticated, service_role;
grant execute on function public.listar_cierres_fallidos_admin() to authenticated;
