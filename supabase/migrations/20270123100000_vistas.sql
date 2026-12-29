-- Vistas de lives y subastas: cuántas personas distintas las vieron. Solo cuenta, no ordena nada.

create table moderacion.vistas (
  tipo text not null check (tipo in ('live', 'subasta')),
  objetivo_id uuid not null,
  -- El usuario, o el número al azar del navegador cuando no hay cuenta.
  persona uuid not null,
  con_cuenta boolean not null,
  vista_en timestamptz not null default now(),
  -- con_cuenta en la clave: un visitante no puede ocupar el lugar de un usuario mandando su id.
  primary key (tipo, objetivo_id, con_cuenta, persona)
);
create index vistas_tope_idx on moderacion.vistas (persona, vista_en) where not con_cuenta;

create table moderacion.vistas_total (
  tipo text not null check (tipo in ('live', 'subasta')),
  objetivo_id uuid not null,
  con_cuenta boolean not null,
  personas integer not null check (personas > 0),
  primary key (tipo, objetivo_id, con_cuenta)
);

alter table moderacion.vistas enable row level security;
alter table moderacion.vistas_total enable row level security;
revoke all on moderacion.vistas, moderacion.vistas_total from public, anon, authenticated, service_role;

create function public.registrar_vistas(p_tipo text, p_ids uuid[], p_visitante uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid := (select auth.uid());
  v_con_cuenta boolean := v_usuario is not null;
  v_persona uuid := coalesce(v_usuario, p_visitante);
  v_cupo integer;
begin
  if p_tipo is null or p_tipo not in ('live', 'subasta') or p_ids is null or v_persona is null then return; end if;
  if v_con_cuenta and not public.mi_cuenta_remata_habilitada() then return; end if;

  if not v_con_cuenta then
    -- Sin el candado, dos pedidos a la vez del mismo visitante pasarían el tope.
    perform pg_advisory_xact_lock(hashtextextended('vistas:' || v_persona::text, 0));
    select 300 - count(*) into v_cupo from moderacion.vistas v
     where v.persona = v_persona and not v.con_cuenta and v.vista_en > now() - interval '1 hour';
    if v_cupo <= 0 then return; end if;
  end if;

  -- El total suma solo lo realmente insertado; el orden por id evita bloqueos cruzados entre pedidos.
  with pedidos as (
    select distinct u.id from unnest(p_ids) with ordinality as u(id, n) where u.n <= 50 and u.id is not null
  ), nuevos as (
    select p.id from pedidos p
     where (case p_tipo
              when 'live' then exists (
                select 1 from public.lives l
                 where l.id = p.id and l.estado = 'en_vivo' and not (v_con_cuenta and l.vendedor_id = v_persona))
              else exists (
                select 1 from public.subastas s
                 where s.id = p.id and s.estado = 'activa' and s.finaliza_en > now()
                   and not (v_con_cuenta and s.vendedor_id = v_persona))
            end)
       and not exists (
         select 1 from moderacion.vistas v
          where v.tipo = p_tipo and v.objetivo_id = p.id and v.con_cuenta = v_con_cuenta and v.persona = v_persona)
     order by p.id
     limit v_cupo
  ), insertadas as (
    insert into moderacion.vistas (tipo, objetivo_id, persona, con_cuenta)
    select p_tipo, n.id, v_persona, v_con_cuenta from nuevos n order by n.id
    on conflict do nothing
    returning objetivo_id
  )
  insert into moderacion.vistas_total as t (tipo, objetivo_id, con_cuenta, personas)
  select p_tipo, i.objetivo_id, v_con_cuenta, 1 from insertadas i order by i.objetivo_id
  on conflict (tipo, objetivo_id, con_cuenta) do update set personas = t.personas + 1;
end;
$$;

-- Lo terminado no vuelve a estar al aire ni activo, así que borrar su detalle no permite contarlo otra vez.
create function moderacion.limpiar_vistas() returns void
language sql security definer set search_path = '' as $$
  delete from moderacion.vistas v
   where case v.tipo
     when 'live' then not exists (
       select 1 from public.lives l
        where l.id = v.objetivo_id
          and (l.estado <> 'finalizado' or coalesce(l.finalizado_en, l.created_at) >= now() - interval '30 days'))
     else not exists (
       select 1 from public.subastas s
        where s.id = v.objetivo_id
          and (s.estado not in ('finalizada', 'cancelada')
               or coalesce(s.finalizada_real_en, s.finaliza_en) >= now() - interval '30 days'))
   end;
$$;

revoke all on function public.registrar_vistas(text, uuid[], uuid), moderacion.limpiar_vistas()
  from public, anon, authenticated, service_role;
grant execute on function public.registrar_vistas(text, uuid[], uuid) to anon, authenticated;

select cron.schedule('limpiar-vistas', '30 7 * * *', $$select moderacion.limpiar_vistas()$$);
