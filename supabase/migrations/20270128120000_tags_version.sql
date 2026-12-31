-- Versión de los tags de cada live: un guardado atrasado se rechaza (odd/tasks/cierre-cinco.md S4).
-- Aparte de lives, que es pública y se publica por Realtime.
create table moderacion.live_tags_version (
  live_id uuid primary key references public.lives (id) on delete cascade,
  version bigint not null
);
alter table moderacion.live_tags_version enable row level security;
revoke all on moderacion.live_tags_version from public, anon, authenticated, service_role;

drop function public.guardar_tags_live(uuid, text[]);

create function public.guardar_tags_live(p_live_id uuid, p_tags text[], p_version bigint default null)
returns jsonb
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
  v_version bigint;
begin
  if v_error is not null then return v_error; end if;
  -- Mismo candado que quitar_tag_live: un retiro y un guardado no se cruzan.
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  -- Un pedido cortado por tiempo puede llegar después de uno más nuevo. Sin versión: la web anterior.
  v_version := coalesce((select t.version from moderacion.live_tags_version t where t.live_id = p_live_id), 0);
  if p_version <> v_version then
    return moderacion.error_live('TAGS_DESACTUALIZADOS', 'Tus tags cambiaron mientras tanto. Volvé a guardarlos.')
      || jsonb_build_object('version', v_version);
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
  insert into moderacion.live_tags_version (live_id, version) values (p_live_id, v_version + 1)
  on conflict (live_id) do update set version = excluded.version;
  return jsonb_build_object('ok', true, 'tags', to_jsonb(v_tags), 'version', v_version + 1);
end;
$$;

revoke all on function public.guardar_tags_live(uuid, text[], bigint) from public, anon, authenticated, service_role;
grant execute on function public.guardar_tags_live(uuid, text[], bigint) to authenticated, service_role;
