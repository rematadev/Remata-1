-- =============================================================================
-- Fix: procesar_puja
--
-- Before: the function ran with the caller's permissions. RLS only lets the
-- seller update `subastas`, so a buyer's bid was inserted but the auction's
-- precio_actual, ganador_id, total_pujas and finaliza_en were silently left
-- unchanged. It also trusted p_comprador_id, so anyone could bid on behalf of
-- another user.
--
-- After: SECURITY DEFINER with a fixed search_path; the bidder must be the
-- authenticated user (auth.uid()); only `authenticated` may execute it.
-- Signature and return shape are unchanged.
-- =============================================================================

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

  if v_subasta.estado != 'activa' then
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
