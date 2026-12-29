-- Tags de lives, buscador de lives al aire y retiro de tags por Remata.

-- Gemela de palabrasBusqueda en apps/web/lib/lives/tags.ts: cambiar las dos juntas.
create function public.palabras_busqueda(p_texto text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(
           case when r.p like '%z' then left(r.p, -1) || 'c' else r.p end order by r.n), '{}')
    from (
      select s.n, case when char_length(s.p) > 3 and s.p like '%e' then left(s.p, -1) else s.p end as p
        from (
          select w.n, case when char_length(w.p) > 3 and w.p like '%s' then left(w.p, -1) else w.p end as p
            from regexp_split_to_table(
                   lower(regexp_replace(normalize(coalesce(p_texto, ''), NFD),
                                        '[ʰ-ͯ^`¨¯´·¸]', '', 'g')),
                   '[^a-z0-9]+') with ordinality as w(p, n)
           where w.p <> '' and w.p <> all (array['a','al','con','de','del','e','el','en','la','las','los','o',
                                                 'para','por','u','un','una','unas','unos','y'])
        ) s
    ) r;
$$;

create table public.live_tags (
  live_id uuid not null references public.lives (id) on delete cascade,
  clave text not null check (clave <> ''),
  tag text not null check (char_length(tag) between 2 and 30),
  orden smallint not null check (orden between 1 and 5),
  primary key (live_id, clave)
);

create table moderacion.palabras_tag_bloqueadas (palabra text primary key);
insert into moderacion.palabras_tag_bloqueadas (palabra) values
  ('porno'), ('pornografia'), ('xxx'), ('sexo'), ('escort'), ('prostituta'), ('puta'), ('puto'), ('mierda'),
  ('cocaina'), ('marihuana'), ('droga'), ('extasis'), ('metanfetamina'), ('municion'), ('fusil'), ('revolver');

create table moderacion.live_tags_retirados (
  live_id uuid not null references public.lives (id) on delete cascade,
  clave text not null,
  tag text not null,
  admin_id uuid not null,
  retirado_en timestamptz not null default now(),
  primary key (live_id, clave)
);

alter table public.live_tags enable row level security;
alter table moderacion.palabras_tag_bloqueadas enable row level security;
alter table moderacion.live_tags_retirados enable row level security;
revoke all on public.live_tags, moderacion.palabras_tag_bloqueadas, moderacion.live_tags_retirados
  from public, anon, authenticated, service_role;
grant select on public.live_tags to anon, authenticated;
grant select, insert, update, delete on public.live_tags to service_role;

create policy live_tags_select on public.live_tags for select to anon, authenticated
  using (exists (select 1 from public.lives l where l.id = live_id));
create policy cuenta_remata_habilitada on public.live_tags as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

create function public.guardar_tags_live(p_live_id uuid, p_tags text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_texto text;
  v_tag text;
  v_palabras text[];
  v_clave text;
  v_tags text[] := '{}';
  v_claves text[] := '{}';
begin
  if v_error is not null then return v_error; end if;
  -- Mismo candado que quitar_tag_live: un retiro y un guardado no se cruzan.
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  if p_tags is null then
    return moderacion.error_live('TAGS_INVALIDOS', 'Escribí al menos 2 letras.');
  end if;
  if array_ndims(p_tags) > 1 then
    return moderacion.error_live('TAGS_INVALIDOS', 'Usá solo letras, números y espacios.');
  end if;
  if cardinality(p_tags) > 20 then
    return moderacion.error_live('TAGS_INVALIDOS', 'Podés poner hasta 5 tags.');
  end if;

  foreach v_texto in array p_tags loop
    if char_length(v_texto) > 200 then
      return moderacion.error_live('TAGS_INVALIDOS', 'Cada tag puede tener hasta 30 letras.');
    end if;
    v_tag := btrim(regexp_replace(replace(normalize(coalesce(v_texto, ''), NFC), '#', ' '),
                                  '[\s  -     　﻿]+', ' ', 'g'));
    v_palabras := public.palabras_busqueda(v_tag);
    v_clave := array_to_string(v_palabras, ' ');
    if char_length(v_tag) < 2 or v_clave = '' then
      return moderacion.error_live('TAGS_INVALIDOS', 'Escribí al menos 2 letras.');
    end if;
    if char_length(v_tag) > 30 then
      return moderacion.error_live('TAGS_INVALIDOS', 'Cada tag puede tener hasta 30 letras.');
    end if;
    if lower(v_tag) !~ '^[a-z0-9áéíóúüñàèìòùâêîôûãõç ]+$' then
      return moderacion.error_live('TAGS_INVALIDOS', 'Usá solo letras, números y espacios.');
    end if;
    if exists (select 1 from moderacion.palabras_tag_bloqueadas b
                where public.palabras_busqueda(b.palabra) && v_palabras) then
      return moderacion.error_live('TAG_BLOQUEADO', 'Ese tag no se puede usar.');
    end if;
    if exists (select 1 from moderacion.live_tags_retirados r where r.live_id = p_live_id and r.clave = v_clave) then
      return moderacion.error_live('TAG_RETIRADO', 'Remata quitó ese tag de este live.');
    end if;
    if v_clave <> all (v_claves) then
      v_tags := v_tags || v_tag;
      v_claves := v_claves || v_clave;
    end if;
  end loop;
  if cardinality(v_tags) > 5 then
    return moderacion.error_live('TAGS_INVALIDOS', 'Podés poner hasta 5 tags.');
  end if;

  delete from public.live_tags where live_id = p_live_id;
  insert into public.live_tags (live_id, clave, tag, orden)
  select p_live_id, t.clave, t.tag, t.orden
    from unnest(v_claves, v_tags) with ordinality as t(clave, tag, orden);
  return jsonb_build_object('ok', true, 'tags', to_jsonb(v_tags));
end;
$$;

-- Invoker: el RLS de lives, productos y tags ya decide qué ve cada uno. Los lives de cuentas
-- suspendidas no aparecen porque moderacion.cerrar_lives() los finaliza.
create function public.buscar_lives(p_q text) returns table (live_id uuid, grupo smallint)
language sql stable security invoker set search_path = '' as $$
  with q as materialized (
    select (public.palabras_busqueda(left(p_q, 80)))[1:8] as palabras
  ), aire as (
    select l.id, l.iniciado_en, q.palabras,
           array(select w from public.live_tags t, unnest(string_to_array(t.clave, ' ')) as w
                  where t.live_id = l.id) as en_tags,
           public.palabras_busqueda(l.titulo) as en_titulo
      from public.lives l cross join q
     where l.estado = 'en_vivo' and cardinality(q.palabras) > 0
  ), clasificados as (
    select a.id, a.iniciado_en,
           (case
              when a.palabras <@ a.en_tags then 1
              when a.palabras <@ (a.en_tags || a.en_titulo) then 2
              when a.palabras <@ (a.en_tags || a.en_titulo || array(
                     select w
                       from public.live_productos lp
                       join public.productos p on p.id = lp.producto_id
                       left join public.subcategorias s on s.id = p.subcategoria_id,
                            unnest(public.palabras_busqueda(p.titulo || ' ' || coalesce(s.nombre, ''))) as w
                      where lp.live_id = a.id and lp.quitado_en is null
                        and lp.estado <> 'vendido' and p.estado <> 'vendido')) then 3
            end)::smallint as grupo
      from aire a
  )
  select c.id, c.grupo from clasificados c
   where c.grupo is not null
   order by c.grupo, c.iniciado_en desc nulls last, c.id
   limit 50;
$$;

create function public.listar_tags_admin() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No autorizado.');
  end if;
  return jsonb_build_object('ok', true, 'lives', coalesce((
    select jsonb_agg(jsonb_build_object(
             'live_id', l.id, 'titulo', l.titulo, 'vendedor', moderacion.nombre_corto(l.vendedor_id),
             'tags', (select jsonb_agg(jsonb_build_object('clave', t.clave, 'tag', t.tag) order by t.orden)
                        from public.live_tags t where t.live_id = l.id))
           order by l.iniciado_en desc, l.id)
      from public.lives l
     where l.estado = 'en_vivo' and exists (select 1 from public.live_tags t where t.live_id = l.id)
  ), '[]'::jsonb));
end;
$$;

create function public.quitar_tag_live(p_live_id uuid, p_clave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.puede_actuar();
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No autorizado.');
  end if;
  perform 1 from public.lives where id = p_live_id for update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if coalesce(btrim(p_clave), '') = '' or char_length(p_clave) > 200 then
    return moderacion.error_live('TAGS_INVALIDOS', 'Tag no válido.');
  end if;
  -- Se registra aunque el vendedor lo haya sacado recién: igual no puede volver a ponerlo.
  insert into moderacion.live_tags_retirados (live_id, clave, tag, admin_id)
  values (p_live_id, p_clave,
          coalesce((select t.tag from public.live_tags t where t.live_id = p_live_id and t.clave = p_clave), p_clave),
          auth.uid())
  on conflict do nothing;
  delete from public.live_tags where live_id = p_live_id and clave = p_clave;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.palabras_busqueda(text), public.buscar_lives(text),
  public.guardar_tags_live(uuid, text[]), public.listar_tags_admin(), public.quitar_tag_live(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.palabras_busqueda(text), public.buscar_lives(text)
  to anon, authenticated, service_role;
grant execute on function public.guardar_tags_live(uuid, text[]), public.listar_tags_admin(),
  public.quitar_tag_live(uuid, text) to authenticated, service_role;
