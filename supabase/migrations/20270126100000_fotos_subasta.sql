-- Fotos obligatorias al publicar una subasta: entre 1 y 6, todas propias y existentes.

-- Propia: URL pública de fotos-productos del emisor del token, en la carpeta del vendedor o de quien
-- moderó alguno de sus lives (la carga rápida sube a la carpeta de quien carga), y el objeto existe.
create function moderacion.foto_de_vendedor(p_url text, p_vendedor uuid) returns boolean
language sql stable set search_path = '' as $$
  with f as (
    select substring(p_url from '/storage/v1/object/public/fotos-productos/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp))$') as nombre,
      substring((select auth.jwt()) ->> 'iss' from '^(https?://.+)/auth/v1/?$') as base
  )
  select exists (
    select 1 from f
      join storage.objects o on o.bucket_id = 'fotos-productos' and o.name = f.nombre
     where p_url = f.base || '/storage/v1/object/public/fotos-productos/' || f.nombre
       and (split_part(f.nombre, '/', 1) = p_vendedor::text or exists (
         select 1 from public.live_moderadores m join public.lives l on l.id = m.live_id
          where l.vendedor_id = p_vendedor and m.usuario_id::text = split_part(f.nombre, '/', 1)
       ))
  );
$$;

-- Al menos una, y ninguna de otro lado.
create function moderacion.fotos_de_vendedor(p_fotos jsonb, p_vendedor uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(bool_and(moderacion.foto_de_vendedor(f.url, p_vendedor)), false)
    from jsonb_array_elements_text(case when jsonb_typeof(p_fotos) = 'array' then p_fotos else '[]'::jsonb end) as f(url);
$$;

-- Lista ordenada pedida por quien publica: URLs que el producto ya tiene o rutas recién subidas.
-- p_fotos null conserva las actuales.
create function moderacion.fotos_publicacion(p_fotos text[], p_vendedor uuid, p_actuales jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  c_uuid constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  v_base text := substring((select auth.jwt()) ->> 'iss' from '^(https?://.+)/auth/v1/?$');
  v_actuales jsonb := case when jsonb_typeof(p_actuales) = 'array' then p_actuales else '[]'::jsonb end;
  v_fotos jsonb := '[]'::jsonb;
  v_foto text;
begin
  if p_fotos is null then
    v_fotos := v_actuales;
  else
    if cardinality(p_fotos) > 6 then
      return moderacion.error_live('DEMASIADAS_FOTOS', 'Podés subir hasta 6 fotos.');
    end if;
    foreach v_foto in array p_fotos loop
      if v_foto is null then
        return moderacion.error_live('FOTO_INVALIDA', 'Volvé a subir la foto.');
      end if;
      if not v_actuales @> jsonb_build_array(v_foto) then
        -- Menos de 12 h: la limpieza de huérfanas (24 h) no puede borrarla mientras se usa.
        if v_base is null or v_foto !~ ('^' || p_vendedor::text || '/' || c_uuid || '\.(jpg|png|webp)$')
           or not exists (
             select 1 from storage.objects where bucket_id = 'fotos-productos' and name = v_foto
               and created_at > clock_timestamp() - interval '12 hours'
           ) then
          return moderacion.error_live('FOTO_INVALIDA', 'Volvé a subir la foto.');
        end if;
        v_foto := v_base || '/storage/v1/object/public/fotos-productos/' || v_foto;
      end if;
      if v_fotos @> jsonb_build_array(v_foto) then
        return moderacion.error_live('FOTO_REPETIDA', 'Hay una foto repetida.');
      end if;
      v_fotos := v_fotos || jsonb_build_array(v_foto);
    end loop;
  end if;
  if not exists (
    select 1 from jsonb_array_elements_text(v_fotos) as f(url)
     where moderacion.foto_de_vendedor(f.url, p_vendedor)
  ) then
    return moderacion.error_live('FOTO_REQUERIDA', 'Agregá al menos una foto.');
  end if;
  if not moderacion.fotos_de_vendedor(v_fotos, p_vendedor) then
    return moderacion.error_live('FOTO_INVALIDA', 'Volvé a subir la foto.');
  end if;
  return jsonb_build_object('ok', true, 'fotos', v_fotos);
end;
$$;

-- Se reemplaza la firma: dos sobrecargas serían ambiguas para PostgREST. El default mantiene a la web anterior.
drop function public.publicar_borrador(uuid, text, text, text, text, text, numeric, numeric, text);

create function public.publicar_borrador(
  p_producto_id uuid, p_titulo text, p_descripcion text, p_categoria_id text, p_subcategoria_id text,
  p_condicion text, p_precio numeric, p_incremento numeric, p_duracion text, p_fotos text[] default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_titulo text := regexp_replace(coalesce(p_titulo, ''), '^\s+|\s+$', '', 'g');
  v_descripcion text := regexp_replace(coalesce(p_descripcion, ''), '^\s+|\s+$', '', 'g');
  v_precio numeric := round(p_precio, 2);
  v_duracion interval := case p_duracion
    when '1h' then interval '1 hour' when '3h' then interval '3 hours' when '6h' then interval '6 hours'
    when '12h' then interval '12 hours' when '1d' then interval '24 hours' when '3d' then interval '72 hours'
    when '7d' then interval '168 hours' end;
  v_producto public.productos%rowtype;
  v_fotos jsonb;
  v_ahora timestamptz;
  v_subasta_id uuid;
begin
  if v_error is not null then return v_error; end if;

  -- Los mismos límites que el formulario de publicar.
  if char_length(v_titulo) not between 5 and 120 then
    return moderacion.error_live('TITULO_INVALIDO', 'El título tiene que tener entre 5 y 120 caracteres.');
  end if;
  if char_length(v_descripcion) not between 10 and 2000 then
    return moderacion.error_live('DESCRIPCION_INVALIDA', 'La descripción tiene que tener entre 10 y 2000 caracteres.');
  end if;
  if not exists (
    select 1 from public.subcategorias where id = p_subcategoria_id and categoria_id = p_categoria_id
  ) then
    return moderacion.error_live('CATEGORIA_INVALIDA', 'Elegí una categoría y una subcategoría que correspondan.');
  end if;
  if p_condicion is null
     or p_condicion <> all (pg_catalog.enum_range(null::public.condicion_producto)::text[]) then
    return moderacion.error_live('CONDICION_INVALIDA', 'Elegí la condición del producto.');
  end if;
  -- NaN ordena por encima de cualquier número: lo frena el tope.
  if v_precio is null or v_precio < 1 or v_precio > 999999 then
    return moderacion.error_live('PRECIO_INVALIDO', 'El precio base tiene que estar entre Bs 1 y Bs 999.999.');
  end if;
  if p_incremento is null or p_incremento < 10 or p_incremento > 10000 or p_incremento % 10 <> 0 then
    return moderacion.error_live('INCREMENTO_INVALIDO', 'El incremento tiene que ser un múltiplo de Bs 10, hasta Bs 10.000.');
  end if;
  if v_duracion is null then
    return moderacion.error_live('DURACION_INVALIDA', 'Elegí la duración de la subasta.');
  end if;

  perform 1 from public.lives l
    where exists (select 1 from public.live_productos lp where lp.live_id = l.id and lp.producto_id = p_producto_id)
      and l.vendedor_id = v_usuario
    order by l.id for share;
  perform 1 from public.live_productos lp
    join public.lives l on l.id = lp.live_id
   where lp.producto_id = p_producto_id and l.vendedor_id = v_usuario
   order by lp.id for update of lp;
  select * into v_producto from public.productos
   where id = p_producto_id and vendedor_id = v_usuario for update;
  if not found then
    return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
  end if;

  -- Con el producto bloqueado ya no entran subastas, reservas ni altas en un live.
  if exists (select 1 from public.subastas where producto_id = p_producto_id) then
    return moderacion.error_live('YA_TUVO_SUBASTA', 'Este producto ya tuvo una subasta.');
  end if;
  if v_producto.estado = 'reservado' or exists (
    select 1 from public.live_reservas where producto_id = p_producto_id and estado = 'abierta'
  ) then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'El producto está reservado en un live.');
  end if;
  if v_producto.estado in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_producto.estado <> 'borrador' then
    return moderacion.error_live('PRODUCTO_NO_DISPONIBLE', 'Este producto ya no se puede publicar.');
  end if;
  if exists (
    select 1 from public.live_productos lp join public.lives l on l.id = lp.live_id
     where lp.producto_id = p_producto_id and lp.quitado_en is null and l.estado in ('preparando', 'en_vivo')
  ) then
    return moderacion.error_live('PRODUCTO_EN_LIVE', 'El producto está en un live. Podés subastarlo cuando termine.');
  end if;

  v_fotos := moderacion.fotos_publicacion(p_fotos, v_usuario, v_producto.fotos);
  if not (v_fotos ->> 'ok')::boolean then return v_fotos; end if;

  update public.productos
     set titulo = v_titulo, descripcion = v_descripcion, categoria_id = p_categoria_id,
         subcategoria_id = p_subcategoria_id, condicion = p_condicion::public.condicion_producto,
         precio_base = v_precio, estado = 'en_subasta', fotos = v_fotos -> 'fotos',
         tienda_id = coalesce((select id from public.tiendas where usuario_id = v_usuario), tienda_id)
   where id = p_producto_id;
  v_ahora := clock_timestamp();
  insert into public.subastas (producto_id, vendedor_id, estado, precio_actual, incremento_minimo, moneda, inicia_en, finaliza_en)
  values (p_producto_id, v_usuario, 'activa', v_precio, p_incremento, v_producto.moneda, v_ahora, v_ahora + v_duracion)
  returning id into v_subasta_id;
  return jsonb_build_object('ok', true, 'subasta_id', v_subasta_id);
end;
$$;

-- Producto y subasta nuevos, juntos o nada. p_producto_id lo genera el cliente: repetir devuelve la misma subasta.
create function public.publicar_subasta(
  p_producto_id uuid, p_titulo text, p_descripcion text, p_categoria_id text, p_subcategoria_id text,
  p_condicion text, p_precio numeric, p_incremento numeric, p_duracion text, p_fotos text[]
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_reusada jsonb := moderacion.error_live('SOLICITUD_REUSADA', 'No pudimos repetir la publicación. Recargá la página.');
  v_subasta_id uuid;
  v_alta jsonb;
begin
  if v_error is not null then return v_error; end if;
  if p_producto_id is null then
    return moderacion.error_live('DATOS_INVALIDOS', 'Revisá los datos del producto.');
  end if;

  -- Serializa las publicaciones del mismo vendedor; va antes de cualquier candado de filas.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.publicar:' || v_usuario::text, 0));

  if exists (select 1 from public.productos where id = p_producto_id) then
    select s.id into v_subasta_id from public.subastas s join public.productos p on p.id = s.producto_id
     where p.id = p_producto_id and p.vendedor_id = v_usuario;
    if v_subasta_id is null then return v_reusada; end if;
    return jsonb_build_object('ok', true, 'subasta_id', v_subasta_id);
  end if;

  -- El bloque deshace el producto si la publicación se rechaza.
  begin
    -- Datos provisorios: publicar_borrador valida y escribe los definitivos.
    insert into public.productos (id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
    values (p_producto_id, v_usuario, 'otros', 'otros-otros', 'Publicación nueva', 'buen_estado', 'borrador', 1)
    on conflict (id) do nothing;
    -- Otro vendedor usó el mismo id a la vez (el candado es por vendedor).
    if not found then return v_reusada; end if;
    v_alta := public.publicar_borrador(p_producto_id, p_titulo, p_descripcion, p_categoria_id, p_subcategoria_id,
      p_condicion, p_precio, p_incremento, p_duracion, coalesce(p_fotos, '{}'));
    if not (v_alta ->> 'ok')::boolean then
      raise exception using errcode = 'RMT01';
    end if;
  exception when sqlstate 'RMT01' then
    return v_alta;
  end;
  return v_alta;
end;
$$;

-- El alta directa de un cliente también exige una foto propia. Las funciones del sistema quedan fuera.
create function moderacion.exigir_foto_subasta() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.productos p
     where p.id = new.producto_id and moderacion.fotos_de_vendedor(p.fotos, new.vendedor_id)
  ) then
    raise exception using errcode = '42501', message = 'Agregá al menos una foto.';
  end if;
  return new;
end;
$$;

-- WHEN se evalúa con el rol que escribe. El nombre ordena último: los demás rechazos conservan su mensaje.
create trigger zz_exigir_foto_subasta before insert on public.subastas
for each row when (current_user in ('authenticated', 'anon'))
execute function moderacion.exigir_foto_subasta();

-- Con la subasta publicada, un cliente no puede vaciar las fotos ni poner las de otro lado.
create function moderacion.proteger_fotos_subasta() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fotos is distinct from old.fotos
     and exists (select 1 from public.subastas where producto_id = new.id)
     and (not moderacion.fotos_de_vendedor(new.fotos, new.vendedor_id) or jsonb_array_length(new.fotos) > 6) then
    raise exception using errcode = '42501', message = 'La subasta necesita entre 1 y 6 fotos propias.';
  end if;
  return new;
end;
$$;

create trigger zz_proteger_fotos_subasta before update of fotos on public.productos
for each row when (current_user in ('authenticated', 'anon'))
execute function moderacion.proteger_fotos_subasta();

revoke all on function moderacion.foto_de_vendedor(text, uuid), moderacion.fotos_de_vendedor(jsonb, uuid),
  moderacion.proteger_fotos_subasta(), moderacion.fotos_publicacion(text[], uuid, jsonb),
  moderacion.exigir_foto_subasta(),
  public.publicar_borrador(uuid, text, text, text, text, text, numeric, numeric, text, text[]),
  public.publicar_subasta(uuid, text, text, text, text, text, numeric, numeric, text, text[])
  from public, anon, authenticated, service_role;
grant execute on function
  public.publicar_borrador(uuid, text, text, text, text, text, numeric, numeric, text, text[]),
  public.publicar_subasta(uuid, text, text, text, text, text, numeric, numeric, text, text[])
  to authenticated, service_role;
