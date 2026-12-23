-- Chat del live: 1-200 caracteres, máximo 5 mensajes cada 10 segundos por usuario.

create table public.live_mensajes (
  id uuid primary key default extensions.gen_random_uuid(),
  live_id uuid not null references public.lives (id) on delete cascade,
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  autor_nombre text not null,
  texto text not null check (char_length(texto) between 1 and 200),
  oculto_en timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index live_mensajes_live_idx on public.live_mensajes (live_id, created_at);
create index live_mensajes_usuario_idx on public.live_mensajes (usuario_id, created_at);

alter table public.live_mensajes enable row level security;
revoke all on public.live_mensajes from public, anon, authenticated;
grant select on public.live_mensajes to anon, authenticated;
grant select, insert, update, delete on public.live_mensajes to service_role;

create policy live_mensajes_select on public.live_mensajes for select to anon, authenticated
  using (oculto_en is null and exists (select 1 from public.lives l where l.id = live_id));
create policy cuenta_remata_habilitada on public.live_mensajes as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

create function public.enviar_mensaje_live(p_live_id uuid, p_texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_texto text := regexp_replace(coalesce(p_texto, ''), '^\s+|\s+$', '', 'g');
  v_id uuid;
begin
  if v_error is not null then return v_error; end if;
  if not exists (select 1 from public.lives where id = p_live_id and estado = 'en_vivo' for share) then
    return moderacion.error_live('LIVE_NO_ACTIVO', 'El live no está al aire.');
  end if;
  if char_length(v_texto) not between 1 and 200 then
    return moderacion.error_live('MENSAJE_INVALIDO', 'El mensaje tiene que tener entre 1 y 200 caracteres.');
  end if;
  -- Serializa los envíos del mismo usuario para que el límite no se esquive en paralelo.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.chat:' || auth.uid()::text, 0));
  if (select count(*) from public.live_mensajes
       where usuario_id = auth.uid() and created_at > clock_timestamp() - interval '10 seconds') >= 5 then
    return moderacion.error_live('LIMITE_MENSAJES', 'Estás escribiendo muy rápido. Esperá unos segundos.');
  end if;
  insert into public.live_mensajes (live_id, usuario_id, autor_nombre, texto)
  values (p_live_id, auth.uid(), moderacion.nombre_corto(auth.uid()), v_texto)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'mensaje_id', v_id);
end;
$$;

create function public.ocultar_mensaje_live(p_mensaje_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live_id uuid;
begin
  if v_error is not null then return v_error; end if;
  select l.id into v_live_id from public.live_mensajes m
    join public.lives l on l.id = m.live_id
   where m.id = p_mensaje_id and l.vendedor_id = auth.uid();
  if v_live_id is null then
    return moderacion.error_live('MENSAJE_NO_ENCONTRADO', 'Mensaje no encontrado.');
  end if;
  update public.live_mensajes set oculto_en = clock_timestamp() where id = p_mensaje_id and oculto_en is null;
  if found then
    update public.lives set mensajes_ocultos = array_append(mensajes_ocultos, p_mensaje_id) where id = v_live_id;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.enviar_mensaje_live(uuid, text), public.ocultar_mensaje_live(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.enviar_mensaje_live(uuid, text), public.ocultar_mensaje_live(uuid)
  to authenticated, service_role;

alter publication supabase_realtime add table public.live_mensajes;
