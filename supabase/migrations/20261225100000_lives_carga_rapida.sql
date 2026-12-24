-- Carga rápida en un live: bucket de fotos de productos y alta atómica de producto + producto en vivo.

-- Público para leer por URL. El tipo declarado se guarda y se sirve tal cual: sin SVG ni HTML.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-productos', 'fotos-productos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Solo INSERT: sin políticas de UPDATE ni DELETE nadie pisa, mueve ni borra una foto.
create policy fotos_productos_subir on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fotos-productos'
    and (select public.mi_cuenta_remata_habilitada())
    and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$')
  );

-- Storage comprueba RLS aparte y escribe el objeto con privilegios (y una URL firmada no
-- pasa por RLS): la cuenta y el tope se exigen en la fila que realmente se guarda.
create function moderacion.validar_foto_producto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid := substring(new.name from
    '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/[0-9a-f-]{36}\.(?:jpg|png|webp)$')::uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if v_usuario is null
    or exists (select 1 from moderacion.cuentas where usuario_id = v_usuario)
    or not exists (
      select 1 from auth.users a join public.usuarios u on u.id = a.id
      where a.id = v_usuario and a.phone_confirmed_at is not null
    ) then
    raise exception 'No podés subir esta foto.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.fotos:' || v_usuario::text, 0));
  if (select count(*) from storage.objects
       where bucket_id = new.bucket_id and name like v_usuario::text || '/%' and name <> new.name
         and created_at > clock_timestamp() - interval '24 hours') >= 60 then
    raise exception 'Llegaste al límite de 60 fotos en 24 horas.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function moderacion.validar_foto_producto() from public, anon, authenticated, service_role;

create trigger validar_foto_producto before insert on storage.objects
for each row when (new.bucket_id = 'fotos-productos')
execute function moderacion.validar_foto_producto();

-- productos.fotos acotada para escrituras de clientes. No es un CHECK: así una fila anterior fuera de
-- la regla sigue admitiendo cierres, moderación y copias del sistema, y solo se valida al cambiarla.
-- Tampoco se puede volver a referenciar una foto que la limpieza (24 h) ya podría estar borrando.
create function moderacion.validar_fotos_producto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c_uuid constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  v_antes text := '';
begin
  if tg_op = 'UPDATE' then
    if new.fotos is not distinct from old.fotos then return new; end if;
    v_antes := lower(old.fotos::text);
  end if;
  if (case
       when jsonb_typeof(new.fotos) <> 'array' or octet_length(new.fotos::text) > 8192 then true
       else jsonb_array_length(new.fotos) > 10
         or exists (select 1 from jsonb_array_elements(new.fotos) as f(v) where jsonb_typeof(f.v) <> 'string')
     end) then
    raise exception 'Las fotos no son válidas: hasta 10 direcciones.' using errcode = '23514';
  end if;
  if exists (
    select 1
      from (
        select m[1] as uuid from regexp_matches(lower(new.fotos::text), c_uuid, 'g') as m
        except
        select m[1] from regexp_matches(v_antes, c_uuid, 'g') as m
      ) as nuevas
      join storage.objects o on o.bucket_id = 'fotos-productos'
       and substring(lower(o.name) from '(' || c_uuid || ')\.[a-z]+$') = nuevas.uuid
     where o.created_at < clock_timestamp() - interval '23 hours'
  ) then
    raise exception 'Volvé a subir la foto.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function moderacion.validar_fotos_producto() from public, anon, authenticated, service_role;

-- WHEN se evalúa con el rol que escribe: las funciones security definer y service_role quedan fuera.
create trigger validar_fotos_producto before insert or update of fotos on public.productos
for each row when (current_user in ('authenticated', 'anon'))
execute function moderacion.validar_fotos_producto();

-- Fotos subidas hace más de 24 h que ningún producto usa. Se borran por la API de Storage.
-- En uso: basta con que el UUID del archivo aparezca en cualquier parte de algún productos.fotos.
create function public.fotos_producto_huerfanas(p_limite integer default 100) returns setof text
language sql stable security definer set search_path = '' as $$
  with usadas as (
    select distinct m[1] as uuid
      from public.productos p
     cross join lateral regexp_matches(lower(p.fotos::text),
       '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'g') as m
     where p.fotos <> '[]'::jsonb
  ), viejas as (
    select o.name, o.created_at, substring(lower(o.name) from
      '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.[a-z]+$') as uuid
      from storage.objects o
     where o.bucket_id = 'fotos-productos' and o.created_at < now() - interval '24 hours'
  )
  select v.name from viejas v
   where v.uuid is not null and not exists (select 1 from usadas u where u.uuid = v.uuid)
   order by v.created_at
   limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;
revoke all on function public.fotos_producto_huerfanas(integer) from public, anon, authenticated, service_role;
grant execute on function public.fotos_producto_huerfanas(integer) to service_role;

-- Limpieza diaria de fotos por el mismo endpoint y secretos que el corte de video, en un pedido
-- aparte: una tarea que falla o tarda no afecta a la otra. Sin los dos secretos no hace nada.
-- Para cambiar un secreto usá vault.update_secret: un create_secret que falla deja el valor en el log.
create function moderacion.limpiar_fotos_lives() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secreto text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'lives_limpieza_url';
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'lives_limpieza_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secreto, '') = '' then return; end if;
  -- Timeout corto: pg_net atiende por tandas y un pedido lento demoraría el corte de video.
  perform net.http_post(
    url := v_url,
    body := '{"tarea":"fotos"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secreto),
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'limpiar_fotos_lives: SQLSTATE %', sqlstate;
end;
$$;
revoke all on function moderacion.limpiar_fotos_lives() from public, anon, authenticated, service_role;

-- 07:23 UTC = 03:23 en Bolivia.
select cron.schedule('limpiar-fotos-lives', '23 7 * * *', $$select moderacion.limpiar_fotos_lives()$$);

-- p_producto_id lo genera el cliente: repetir la solicitud devuelve lo ya creado.
create function public.crear_producto_live(
  p_live_id uuid, p_producto_id uuid, p_titulo text, p_precio numeric, p_condicion text, p_foto_path text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_titulo text := regexp_replace(coalesce(p_titulo, ''), '^\s+|\s+$', '', 'g');
  v_precio numeric := round(p_precio, 2);
  -- La URL pública sale del emisor del token firmado: el cliente no puede elegir el dominio.
  v_base text := substring((select auth.jwt()) ->> 'iss' from '^(https?://.+)/auth/v1/?$');
  v_producto public.productos%rowtype;
  v_foto text;
  v_item_id uuid;
  v_alta jsonb;
begin
  if v_error is not null then return v_error; end if;
  if p_live_id is null or p_producto_id is null then
    return moderacion.error_live('DATOS_INVALIDOS', 'Revisá los datos del producto.');
  end if;
  if char_length(v_titulo) not between 5 and 120 then
    return moderacion.error_live('TITULO_INVALIDO', 'El título tiene que tener entre 5 y 120 caracteres.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 999999 then -- mismo tope que el formulario de publicar
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if p_condicion is null
     or p_condicion <> all (pg_catalog.enum_range(null::public.condicion_producto)::text[]) then
    return moderacion.error_live('CONDICION_INVALIDA', 'Elegí la condición del producto.');
  end if;
  if v_base is null or p_foto_path is null or p_foto_path !~ ('^' || v_usuario::text
       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$') then
    return moderacion.error_live('FOTO_INVALIDA', 'Volvé a subir la foto.');
  end if;
  v_foto := v_base || '/storage/v1/object/public/fotos-productos/' || p_foto_path;

  -- Serializa las cargas del mismo vendedor; va antes de cualquier candado de filas.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.carga:' || v_usuario::text, 0));

  select * into v_producto from public.productos where id = p_producto_id;
  if found then
    select id into v_item_id from public.live_productos where live_id = p_live_id and producto_id = p_producto_id;
    if v_item_id is not null and v_producto.vendedor_id = v_usuario and v_producto.titulo = v_titulo
       and v_producto.precio_base = v_precio and v_producto.condicion::text = p_condicion
       and v_producto.fotos = jsonb_build_array(v_foto) then
      return jsonb_build_object('ok', true, 'producto_id', p_producto_id, 'live_producto_id', v_item_id);
    end if;
    return moderacion.error_live('SOLICITUD_REUSADA', 'No pudimos repetir la carga. Volvé a abrir la carga rápida.');
  end if;

  -- Menos de 12 h: la limpieza de huérfanas (24 h) no puede borrarla mientras se usa.
  if not exists (
    select 1 from storage.objects where bucket_id = 'fotos-productos' and name = p_foto_path
      and created_at > clock_timestamp() - interval '12 hours'
  ) then
    return moderacion.error_live('FOTO_INVALIDA', 'Volvé a subir la foto.');
  end if;

  -- El bloque deshace el producto si el live lo rechaza.
  begin
    insert into public.productos (id, tienda_id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, precio_base, fotos)
    values (p_producto_id, (select id from public.tiendas where usuario_id = v_usuario), v_usuario,
      'otros', 'otros-otros', v_titulo, p_condicion::public.condicion_producto, v_precio, jsonb_build_array(v_foto))
    on conflict (id) do nothing;
    -- Otro vendedor usó el mismo id a la vez (el candado es por vendedor).
    if not found then
      return moderacion.error_live('SOLICITUD_REUSADA', 'No pudimos repetir la carga. Volvé a abrir la carga rápida.');
    end if;
    v_alta := public.agregar_producto_live(p_live_id, p_producto_id, v_precio);
    if not (v_alta ->> 'ok')::boolean then
      raise exception using errcode = 'RMT01';
    end if;
  exception when sqlstate 'RMT01' then
    return v_alta;
  end;
  return jsonb_build_object('ok', true, 'producto_id', p_producto_id, 'live_producto_id', v_alta -> 'live_producto_id');
end;
$$;
revoke all on function public.crear_producto_live(uuid, uuid, text, numeric, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.crear_producto_live(uuid, uuid, text, numeric, text, text)
  to authenticated, service_role;
