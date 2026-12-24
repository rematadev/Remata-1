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

-- Fotos subidas hace más de 24 h que ningún producto usa. Se borran por la API de Storage.
create function public.fotos_producto_huerfanas(p_limite integer default 100) returns setof text
language sql stable security definer set search_path = '' as $$
  with usadas as (
    select distinct substring(f.url from '/fotos-productos/(.+)$') as name
      from public.productos p cross join lateral jsonb_array_elements_text(p.fotos) as f(url)
  )
  select o.name from storage.objects o
   where o.bucket_id = 'fotos-productos'
     and o.created_at < now() - interval '24 hours'
     and not exists (select 1 from usadas u where u.name = o.name)
   order by o.created_at
   limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;
revoke all on function public.fotos_producto_huerfanas(integer) from public, anon, authenticated, service_role;
grant execute on function public.fotos_producto_huerfanas(integer) to service_role;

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
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 9999999999.99 then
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
      'otros', 'otros-otros', v_titulo, p_condicion::public.condicion_producto, v_precio, jsonb_build_array(v_foto));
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
