-- Corregir una publicación: título, descripción, categoría y fotos de una subasta que no terminó.

-- Tipo propio en el historial: Pagos y soporte no lo ve y no cambia el último estado de la subasta.
alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr', 'verificacion', 'equipo',
    'live', 'live_producto', 'mensaje', 'apelacion', 'denuncia', 'silencio', 'perfil', 'tienda', 'calificacion',
    'correccion'));

create table moderacion.correcciones (
  id bigint generated always as identity primary key,
  evento_id bigint not null references moderacion.eventos (id),
  subasta_id uuid not null references public.subastas (id) on delete cascade,
  producto_id uuid not null references public.productos (id) on delete cascade,
  -- Solo los campos que cambiaron: titulo, descripcion, categoria, subcategoria.
  antes jsonb not null,
  despues jsonb not null,
  -- [{url, foto_retirada_id}]; sin id si no había archivo propio que guardar.
  fotos_quitadas jsonb not null default '[]'::jsonb,
  motivo text not null check (char_length(motivo) between 1 and 500),
  por uuid not null,
  en timestamptz not null default clock_timestamp()
);
create index correcciones_producto_idx on moderacion.correcciones (producto_id);
create index correcciones_subasta_idx on moderacion.correcciones (subasta_id, id desc);
alter table moderacion.correcciones enable row level security;
revoke all on moderacion.correcciones from public, anon, authenticated, service_role;

-- Espacios de las puntas y saltos de línea del navegador no cuentan como cambio.
create function moderacion.texto_publicado(p_texto text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(replace(coalesce(p_texto, ''), E'\r\n', E'\n'), '^\s+|\s+$', '', 'g');
$$;

-- Lo que corrigió Remata queda fijo, venga de donde venga el cambio.
create function moderacion.proteger_correccion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v record;
begin
  -- Solo corregir_publicacion_admin marca esto, dentro de su transacción.
  if current_setting('remata.corrigiendo', true) = old.id::text then return new; end if;
  select coalesce(bool_or(antes ? 'titulo'), false) as titulo,
         coalesce(bool_or(antes ? 'descripcion'), false) as descripcion,
         coalesce(bool_or(antes ? 'categoria' or antes ? 'subcategoria'), false) as categoria,
         coalesce(bool_or(fotos_quitadas <> '[]'::jsonb), false) as fotos
    into v
    from moderacion.correcciones where producto_id = old.id;
  if (v.titulo and moderacion.texto_publicado(new.titulo) is distinct from moderacion.texto_publicado(old.titulo))
     or (v.descripcion and moderacion.texto_publicado(new.descripcion) is distinct from moderacion.texto_publicado(old.descripcion))
     or (v.categoria and (new.categoria_id, new.subcategoria_id) is distinct from (old.categoria_id, old.subcategoria_id))
     -- Sacar o reordenar sí; sumar no.
     or (v.fotos and new.fotos is distinct from old.fotos and exists (
           select f from jsonb_array_elements(case when jsonb_typeof(new.fotos) = 'array' then new.fotos
                                                   else jsonb_build_array(new.fotos) end) as n(f)
           except select f from jsonb_array_elements(old.fotos) as o(f))) then
    raise exception using errcode = '42501', hint = 'CORREGIDA_POR_REMATA',
      message = 'Remata corrigió esta publicación: eso ya no se puede cambiar.';
  end if;
  return new;
end;
$$;
create trigger zz_proteger_correccion before update on public.productos
for each row
when ((old.titulo, old.descripcion, old.categoria_id, old.subcategoria_id, old.fotos)
    is distinct from (new.titulo, new.descripcion, new.categoria_id, new.subcategoria_id, new.fotos))
execute function moderacion.proteger_correccion();

-- Con pujas, quien vende tampoco cambia las fotos.
drop trigger zz_proteger_producto_con_pujas on public.productos;
create trigger zz_proteger_producto_con_pujas
before update on public.productos
for each row
when (current_user in ('authenticated', 'anon')
  and (old.titulo, old.descripcion, old.condicion, old.categoria_id, old.subcategoria_id, old.precio_base, old.moneda, old.fotos)
      is distinct from (new.titulo, new.descripcion, new.condicion, new.categoria_id, new.subcategoria_id, new.precio_base, new.moneda, new.fotos))
execute function moderacion.proteger_producto_con_pujas();

-- Igual que antes, más: con pujas la descripción no cambia. Sin cambio en el texto, el producto no se toca.
create or replace function moderacion.editar_producto_live(p_live_producto_id uuid, p_precio numeric, p_descripcion text)
 returns jsonb
 language plpgsql
 set search_path = ''
as $function$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_item public.live_productos%rowtype;
  v_live public.lives%rowtype;
  v_estado_producto public.estado_producto;
  v_descripcion text;
  v_cambia boolean;
  v_precio numeric := round(p_precio, 2);
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from moderacion.live_de_producto_propio(p_live_producto_id);
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  select * into v_item from public.live_productos where id = p_live_producto_id for update;
  if v_item.quitado_en is not null then return moderacion.error_producto_quitado_live(); end if;
  select estado, descripcion into v_estado_producto, v_descripcion
    from public.productos where id = v_item.producto_id for update;
  if v_item.estado = 'vendido' or v_estado_producto in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_item.estado = 'reservado' or v_estado_producto = 'reservado' then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'No podés cambiar el precio mientras está reservado.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 9999999999.99 then
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if v_precio <= moderacion.puja_mas_alta(v_item.producto_id) then
    return moderacion.error_live('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.');
  end if;
  if p_descripcion = '' and v_estado_producto <> 'borrador' then
    return moderacion.error_live('DESCRIPCION_INVALIDA', 'Este producto está publicado en Remata: necesita una descripción.');
  end if;
  v_cambia := p_descripcion is not null
    and moderacion.texto_publicado(p_descripcion) is distinct from moderacion.texto_publicado(v_descripcion);
  if v_cambia then
    -- Igual que proteger_producto_con_pujas: una puja en curso no se espera.
    begin
      perform 1 from public.subastas where producto_id = v_item.producto_id for share nowait;
    exception when lock_not_available then
      return moderacion.error_live('CON_PUJAS', 'Con pujas ya no se puede cambiar la descripción.');
    end;
    if exists (select 1 from public.subastas where producto_id = v_item.producto_id and total_pujas > 0)
       or exists (select 1 from public.pujas p join public.subastas s on s.id = p.subasta_id
                   where s.producto_id = v_item.producto_id) then
      return moderacion.error_live('CON_PUJAS', 'Con pujas ya no se puede cambiar la descripción.');
    end if;
  end if;
  update public.live_productos set precio = v_precio where id = v_item.id;
  if v_cambia then
    update public.productos set descripcion = p_descripcion where id = v_item.producto_id;
  end if;
  perform moderacion.registrar_actividad_live(v_live.id,
    case when p_descripcion is null then 'producto_precio' else 'producto_editado' end, v_item.id);
  return jsonb_build_object('ok', true, 'precio', v_precio);
end;
$function$;

-- Panel ------------------------------------------------------------------------------------------

-- Todavía no terminó. También las ocultas y las frenadas por la cuenta en revisión.
create function moderacion.subasta_corregible(p_subasta_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((
    select case
             when e.vendida or e.retenida or e.retiro = 'cancelada' then false
             when e.retiro = 'oculta' then (select r.estado_previo <> 'finalizada' from moderacion.retiros r
                                             where r.subasta_id = s.id)
             when e.pausada then true
             else s.estado in ('programada', 'pausada') or (s.estado = 'activa' and s.finaliza_en > clock_timestamp())
           end
      from public.subastas s cross join lateral moderacion.situacion_subasta(s.id) e
     where s.id = p_subasta_id
  ), false);
$$;

-- La marca para CAMBIO: solo lo que se puede corregir; una puja no la mueve.
create function moderacion.huella_publicacion(p public.productos) returns text
language sql stable set search_path = '' as $$
  select md5(jsonb_build_array(p.titulo, p.descripcion, p.categoria_id, p.subcategoria_id, p.fotos)::text);
$$;

create function public.publicacion_admin(p_subasta_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_s public.subastas%rowtype;
  v_p public.productos%rowtype;
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  select * into v_s from public.subastas where id = p_subasta_id;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Subasta no encontrada.'); end if;
  select * into v_p from public.productos where id = v_s.producto_id;
  return jsonb_build_object('ok', true, 'publicacion', jsonb_build_object(
    'subasta_id', v_s.id, 'producto_id', v_p.id, 'titulo', v_p.titulo, 'descripcion', v_p.descripcion,
    'categoria', v_p.categoria_id, 'subcategoria', v_p.subcategoria_id, 'fotos', v_p.fotos,
    'precio', v_s.precio_actual, 'moneda', v_s.moneda, 'pujas', v_s.total_pujas,
    'postores', (select count(distinct comprador_id) from public.pujas where subasta_id = v_s.id),
    'estado', (select estado from moderacion.situacion_subasta(v_s.id)),
    'vendedor', (select jsonb_build_object('id', u.id, 'nombre', u.nombre_completo)
                   from public.usuarios u where u.id = v_s.vendedor_id),
    'leido', moderacion.huella_publicacion(v_p),
    'puede_corregir', moderacion.subasta_corregible(v_s.id) and moderacion.bloqueo_sobre(v_s.vendedor_id) is null,
    'correcciones', coalesce((
      select jsonb_agg(jsonb_build_object('en', c.en,
               -- A la persona afectada no se le dice quién fue.
               'por', case when v_s.vendedor_id <> (select auth.uid())
                        then (select nombre_completo from public.usuarios where id = c.por) end,
               'motivo', c.motivo, 'antes', c.antes, 'despues', c.despues,
               'fotos_quitadas', coalesce((
                 select jsonb_agg(jsonb_build_object('url', q.f ->> 'url',
                          'ruta_copia', case when r.borrada_en is null then r.id::text || '/' || r.ruta end,
                          'copiada', r.copiada_en is not null) order by q.n)
                   from jsonb_array_elements(c.fotos_quitadas) with ordinality as q(f, n)
                   left join moderacion.fotos_retiradas r on r.id = (q.f ->> 'foto_retirada_id')::uuid
               ), '[]'::jsonb)) order by c.id desc)
        from (select * from moderacion.correcciones where subasta_id = v_s.id order by id desc limit 10) c
    ), '[]'::jsonb)));
end;
$$;

-- Un parámetro null deja ese campo como está. Solo se valida lo que cambia.
create function public.corregir_publicacion_admin(p_subasta_id uuid, p_titulo text, p_descripcion text,
  p_categoria text, p_subcategoria text, p_fotos_quitar text[], p_motivo text, p_leido text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_s public.subastas%rowtype;
  v_p public.productos%rowtype;
  v_titulo text;
  v_descripcion text;
  v_categoria text;
  v_subcategoria text;
  v_quitar text[];
  v_fotos jsonb;
  v_antes jsonb := '{}';
  v_despues jsonb := '{}';
  v_quitadas jsonb := '[]';
  v_url text;
  v_ruta text;
  v_retirada uuid;
  v_partes text[] := '{}';
  v_mensaje text;
  v_evento bigint;
  v_avisados integer := 0;
begin
  if v_error is not null then return v_error; end if;
  -- Subasta, lives, producto: el orden de ocultar_subasta. Una puja o el cierre en curso se esperan.
  v_error := moderacion.tomar_subasta_admin(p_subasta_id);
  if v_error is not null then return v_error; end if;
  select * into v_s from public.subastas where id = p_subasta_id;
  select * into v_p from public.productos where id = v_s.producto_id;
  if not moderacion.subasta_corregible(v_s.id) then
    return moderacion.error_live('ESTADO_INVALIDO', 'Esta subasta ya terminó o fue cancelada.');
  end if;
  if p_leido is distinct from moderacion.huella_publicacion(v_p) then
    return moderacion.error_live('CAMBIO', 'La publicación cambió. Revisala de nuevo.');
  end if;

  v_titulo := case when p_titulo is null
      or moderacion.texto_publicado(p_titulo) = moderacion.texto_publicado(v_p.titulo)
    then v_p.titulo else moderacion.texto_publicado(p_titulo) end;
  v_descripcion := case when p_descripcion is null
      or moderacion.texto_publicado(p_descripcion) = moderacion.texto_publicado(v_p.descripcion)
    then v_p.descripcion else moderacion.texto_publicado(p_descripcion) end;
  v_categoria := coalesce(p_categoria, v_p.categoria_id);
  v_subcategoria := coalesce(p_subcategoria, v_p.subcategoria_id);
  if v_titulo is distinct from v_p.titulo then
    if char_length(v_titulo) not between 5 and 120 then
      return moderacion.error_live('TITULO_INVALIDO', 'El título tiene que tener entre 5 y 120 caracteres.');
    end if;
    v_antes := v_antes || jsonb_build_object('titulo', v_p.titulo);
    v_despues := v_despues || jsonb_build_object('titulo', v_titulo);
    v_partes := v_partes || 'el título'::text;
  end if;
  if v_descripcion is distinct from v_p.descripcion then
    if char_length(v_descripcion) not between 10 and 2000 then
      return moderacion.error_live('DESCRIPCION_INVALIDA', 'La descripción tiene que tener entre 10 y 2000 caracteres.');
    end if;
    v_antes := v_antes || jsonb_build_object('descripcion', v_p.descripcion);
    v_despues := v_despues || jsonb_build_object('descripcion', v_descripcion);
    v_partes := v_partes || 'la descripción'::text;
  end if;
  if (v_categoria, v_subcategoria) is distinct from (v_p.categoria_id, v_p.subcategoria_id) then
    if not exists (select 1 from public.subcategorias where id = v_subcategoria and categoria_id = v_categoria) then
      return moderacion.error_live('CATEGORIA_INVALIDA', 'Elegí una categoría y una subcategoría que correspondan.');
    end if;
    if v_categoria <> v_p.categoria_id then
      v_antes := v_antes || jsonb_build_object('categoria', v_p.categoria_id);
      v_despues := v_despues || jsonb_build_object('categoria', v_categoria);
    end if;
    if v_subcategoria <> v_p.subcategoria_id then
      v_antes := v_antes || jsonb_build_object('subcategoria', v_p.subcategoria_id);
      v_despues := v_despues || jsonb_build_object('subcategoria', v_subcategoria);
    end if;
    v_partes := v_partes || 'la categoría'::text;
  end if;

  select coalesce(array_agg(distinct q), '{}') into v_quitar from unnest(p_fotos_quitar) as q;
  if exists (select 1 from unnest(v_quitar) as q
              where q is null or not v_p.fotos @> jsonb_build_array(q)) then
    return moderacion.error_live('FOTOS_INVALIDAS', 'Esa foto ya no está en la publicación.');
  end if;
  select coalesce(jsonb_agg(f.v order by f.n), '[]'::jsonb) into v_fotos
    from jsonb_array_elements(v_p.fotos) with ordinality as f(v, n)
   where not coalesce(f.v #>> '{}' = any (v_quitar), false);
  if cardinality(v_quitar) > 0 and v_fotos = '[]'::jsonb then
    return moderacion.error_live('ULTIMA_FOTO', 'La publicación no puede quedar sin fotos.');
  end if;
  if v_antes = '{}'::jsonb and cardinality(v_quitar) = 0 then
    return moderacion.error_live('SIN_CAMBIOS', 'No hay nada para cambiar.');
  end if;

  perform set_config('remata.corrigiendo', v_p.id::text, true);
  update public.productos set titulo = v_titulo, descripcion = v_descripcion, categoria_id = v_categoria,
         subcategoria_id = v_subcategoria, fotos = v_fotos
   where id = v_p.id;
  perform set_config('remata.corrigiendo', '', true);

  foreach v_url in array v_quitar loop
    v_ruta := coalesce(substring(v_url from '/fotos-productos/([^?#]+)'), v_url);
    v_retirada := null;
    -- Sin archivo nuestro (dirección externa) no hay nada que copiar ni borrar.
    if exists (select 1 from storage.objects where bucket_id = 'fotos-productos' and name = v_ruta) then
      -- Una copia pendiente del mismo archivo alcanza: la segunda no tendría de dónde copiar.
      if not moderacion.foto_sin_copiar('fotos-productos', v_ruta) then
        perform moderacion.retirar_foto('fotos-productos', v_ruta, v_s.vendedor_id, p_motivo);
      end if;
      select id into v_retirada from moderacion.fotos_retiradas
       where bucket = 'fotos-productos' and ruta = v_ruta order by en desc limit 1;
    end if;
    v_quitadas := v_quitadas || jsonb_build_array(jsonb_build_object('url', v_url, 'foto_retirada_id', v_retirada));
  end loop;

  perform moderacion.registrar_evento(v_s.id, 'correccion', 'publicacion_corregida', p_motivo);
  select max(id) into v_evento from moderacion.eventos where objetivo_id = v_s.id and accion = 'publicacion_corregida';
  insert into moderacion.correcciones (evento_id, subasta_id, producto_id, antes, despues, fotos_quitadas, motivo, por)
  values (v_evento, v_s.id, v_p.id, v_antes, v_despues, v_quitadas, moderacion.limpiar_texto(p_motivo), (select auth.uid()));

  -- Oculta o frenada, las pujas no siguen en pie: queda el aviso que ya tenían.
  if not exists (select 1 from moderacion.retiros where subasta_id = v_s.id)
     and not exists (select 1 from moderacion.pausas where subasta_id = v_s.id and resuelta_en is null) then
    if cardinality(v_partes) > 0 then
      v_mensaje := 'corrigió ' || case cardinality(v_partes) when 1 then v_partes[1]
        else array_to_string(v_partes[1:cardinality(v_partes) - 1], ', ') || ' y ' || v_partes[cardinality(v_partes)] end;
    end if;
    if cardinality(v_quitar) > 0 then
      v_mensaje := concat_ws(' y ', v_mensaje, case cardinality(v_quitar) when 1 then 'quitó una foto'
        else 'quitó ' || cardinality(v_quitar) || ' fotos' end);
    end if;
    perform moderacion.avisar_postores(v_s.id,
      'Remata ' || v_mensaje || '. Tu puja sigue en pie: mirá la publicación de nuevo antes de volver a pujar.');
    select count(distinct comprador_id) into v_avisados from public.pujas where subasta_id = v_s.id;
  end if;
  return jsonb_build_object('ok', true, 'avisados', v_avisados);
end;
$$;

-- "Corregida por Remata": solo la fecha. Quien consulta tiene que poder ver la subasta (RLS).
create function moderacion.ultima_correccion(p_subasta_id uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(en) from moderacion.correcciones where subasta_id = p_subasta_id;
$$;

create function public.correccion_publica(p_subasta_id uuid) returns timestamptz
language sql stable security invoker set search_path = ''
begin atomic
  select moderacion.ultima_correccion(s.id) from public.subastas s where s.id = p_subasta_id;
end;

-- Lo que ya existía, más puede_corregir y corregida_en.
create or replace function public.publicaciones_admin(p_busqueda text default null, p_estado text default null,
  p_usuario_id uuid default null, p_antes_de timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_busqueda text := lower(regexp_replace(moderacion.limpiar_texto(p_busqueda), '^@', ''));
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  if p_estado is not null and p_estado not in ('activa', 'oculta', 'frenada', 'cancelada', 'vendida') then
    return moderacion.error_live('ESTADO_INVALIDO', 'Filtro no válido.');
  end if;
  return jsonb_build_object('ok', true, 'publicaciones', coalesce((
    select jsonb_agg(t.fila order by t.creada_en desc, t.id) from (
      select s.id, s.created_at as creada_en, jsonb_build_object(
          'subasta_id', s.id, 'producto_id', p.id, 'titulo', p.titulo, 'foto', p.fotos -> 0,
          'vendedor_id', s.vendedor_id, 'vendedor_nombre', u.nombre_completo, 'vendedor_usuario', u.nombre_usuario,
          'precio', s.precio_actual, 'moneda', s.moneda, 'total_pujas', s.total_pujas, 'estado', e.estado,
          'motivo', case when e.retiro is not null or e.pausada then (
              select ev.motivo from moderacion.eventos ev where ev.objetivo_id = s.id
                 and ev.accion in ('subasta_ocultada', 'subasta_restaurada', 'subasta_cancelada')
               order by ev.id desc limit 1) end,
          'es_propia', s.vendedor_id = (select auth.uid()),
          'es_del_equipo', moderacion.es_del_equipo(s.vendedor_id),
          'puede_ocultar', a.puede and e.puede_ocultar,
          'puede_restaurar', a.puede and e.puede_restaurar,
          'puede_cancelar', a.puede and e.puede_cancelar,
          'puede_corregir', a.puede and moderacion.subasta_corregible(s.id),
          'corregida_en', moderacion.ultima_correccion(s.id),
          'creada_en', s.created_at, 'finaliza_en', s.finaliza_en) as fila
        from public.subastas s
        join public.productos p on p.id = s.producto_id
        join public.usuarios u on u.id = s.vendedor_id
       cross join lateral moderacion.situacion_subasta(s.id) e
       cross join lateral (select moderacion.bloqueo_sobre(s.vendedor_id) is null as puede) a
       where (p_usuario_id is null or s.vendedor_id = p_usuario_id)
         and (p_antes_de is null or s.created_at < p_antes_de)
         and (p_estado is null or e.estado = p_estado)
         and (v_busqueda = ''
           or strpos(lower(concat_ws(' ', p.titulo, u.nombre_usuario, u.nombre_completo)), v_busqueda) > 0
           or v_busqueda in (s.id::text, p.id::text))
       order by s.created_at desc, s.id
       limit 50
    ) t), '[]'::jsonb));
end;
$$;

-- Lo que ya existía, más las correcciones. "vigente" se cuenta por tipo: corregir no tapa una ocultada.
create or replace function public.mis_avisos_remata() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
begin
  if v_yo is null then return moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.'); end if;
  return jsonb_build_object('ok', true, 'avisos', coalesce((
    with mios as (
      select s.id as objetivo_id, p.titulo, null::text as detalle, null::uuid as live_id, null::uuid as producto_id
        from public.subastas s join public.productos p on p.id = s.producto_id
       where s.vendedor_id = v_yo
      union all
      select l.id, l.titulo, null, l.id, null from public.lives l where l.vendedor_id = v_yo
      union all
      select lp.id, l.titulo, p.titulo, l.id, lp.producto_id from public.live_productos lp
        join public.lives l on l.id = lp.live_id join public.productos p on p.id = lp.producto_id
       where l.vendedor_id = v_yo
      union all
      select m.id, l.titulo, m.texto, l.id, null from public.live_mensajes m join public.lives l on l.id = m.live_id
       where m.usuario_id = v_yo
    ), avisos as (
      select e.id, e.accion, e.objetivo_tipo, e.objetivo_id, m.titulo,
             -- El retiro del tag y su evento salen de la misma transacción.
             case when e.accion = 'tag_quitado' then (select string_agg(r.tag, ', ') from moderacion.live_tags_retirados r
                    where r.live_id = e.objetivo_id and r.retirado_en = e.creado_en)
               else m.detalle end as detalle,
             m.live_id, coalesce(c.producto_id, m.producto_id) as producto_id, e.motivo, e.creado_en,
             e.id = max(e.id) over (partition by e.objetivo_id, e.objetivo_tipo) as vigente,
             c.antes, c.despues, jsonb_array_length(c.fotos_quitadas) as fotos_quitadas
        from mios m join moderacion.eventos e on e.objetivo_id = m.objetivo_id
        left join moderacion.correcciones c on c.evento_id = e.id
       where e.accion in ('subasta_ocultada', 'subasta_restaurada', 'subasta_cancelada',
                          'live_cortado', 'producto_sacado', 'mensaje_ocultado', 'tag_quitado', 'publicacion_corregida')
    )
    -- Las claves de la corrección solo van en su aviso.
    select jsonb_agg(to_jsonb(t) - case when t.accion = 'publicacion_corregida' then '{}'::text[]
             else '{antes,despues,fotos_quitadas}'::text[] end order by t.id desc)
      from (select * from avisos order by id desc limit 50) t
  ), '[]'::jsonb));
end;
$$;

-- Lo que ya existía, más las correcciones: Pagos y soporte no las ve.
create or replace function moderacion.historial_visible(p_tipo text) returns boolean
language sql stable set search_path = '' as $$
  select (moderacion.tiene_nivel('pagos')
      and p_tipo not in ('denuncia', 'silencio', 'perfil', 'tienda', 'calificacion', 'correccion'))
    or (moderacion.tiene_nivel('moderador')
      and p_tipo in ('cuenta', 'publicacion', 'subasta', 'equipo', 'live', 'live_producto', 'mensaje', 'apelacion',
        'denuncia', 'silencio', 'perfil', 'tienda', 'calificacion', 'correccion'));
$$;

create or replace function public.historial_admin(p_persona uuid default null, p_accion text default null,
  p_desde timestamptz default null, p_hasta timestamptz default null, p_antes_de bigint default null)
returns table(id bigint, actor_id uuid, objetivo_id uuid, objetivo_tipo text, accion text, motivo text,
  creado_en timestamptz, actor_nombre text, sobre text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.actor_id, e.objetivo_id, e.objetivo_tipo, e.accion, e.motivo, e.creado_en,
         (select u.nombre_completo from public.usuarios u where u.id = e.actor_id),
         case e.objetivo_tipo
           when 'cuenta' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'equipo' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'apelacion' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'silencio' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'perfil' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'tienda' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = e.objetivo_id)
           when 'calificacion' then (select '@' || u.nombre_usuario from public.calificaciones c
                                       join public.usuarios u on u.id = c.autor_id where c.id = e.objetivo_id)
           when 'denuncia' then (select d.copia from moderacion.denuncias d
                                  where d.objetivo_id = e.objetivo_id order by d.id desc limit 1)
           when 'subasta' then (select p.titulo from public.subastas s join public.productos p on p.id = s.producto_id
                                 where s.id = e.objetivo_id)
           when 'publicacion' then (select p.titulo from public.productos p where p.id = e.objetivo_id)
           when 'correccion' then (select p.titulo from public.subastas s join public.productos p on p.id = s.producto_id
                                   where s.id = e.objetivo_id)
           when 'live' then (select l.titulo from public.lives l where l.id = e.objetivo_id)
           when 'mensaje' then (select l.titulo from public.live_mensajes m join public.lives l on l.id = m.live_id
                                 where m.id = e.objetivo_id)
           when 'live_producto' then (select p.titulo from public.live_productos lp
                                        join public.productos p on p.id = lp.producto_id where lp.id = e.objetivo_id)
           when 'orden' then (select p.titulo from public.ordenes o join public.productos p on p.id = o.producto_id
                               where o.id = e.objetivo_id)
           when 'pago' then (select p.titulo from public.pagos g join public.productos p on p.id = g.producto_id
                              where g.id = e.objetivo_id)
           when 'qr' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = coalesce(
                             (select q.vendedor_id from public.qr_vendedor q where q.id = e.objetivo_id), e.objetivo_id))
           when 'verificacion' then (select '@' || u.nombre_usuario from public.usuarios u where u.id = coalesce(
                             (select v.usuario_id from moderacion.verificaciones v where v.id = e.objetivo_id), e.objetivo_id))
         end
    from moderacion.eventos e
   where moderacion.historial_visible(e.objetivo_tipo)
     -- La nota de un descarte puede nombrar a quien denunció.
     and (e.objetivo_tipo <> 'denuncia' or not exists (select 1 from moderacion.denuncias d
           where d.objetivo_id = e.objetivo_id and d.denunciado_id = (select auth.uid())))
     -- A la persona afectada no se le dice quién fue.
     and (e.objetivo_tipo not in ('silencio', 'perfil', 'tienda') or e.objetivo_id <> (select auth.uid()))
     and (e.objetivo_tipo <> 'calificacion' or not exists (select 1 from public.calificaciones c
           where c.id = e.objetivo_id and c.autor_id = (select auth.uid())))
     and (e.objetivo_tipo <> 'correccion' or not exists (select 1 from public.subastas s
           where s.id = e.objetivo_id and s.vendedor_id = (select auth.uid())))
     and (p_persona is null or e.actor_id = p_persona)
     and (p_accion is null or e.accion = p_accion)
     and (p_desde is null or e.creado_en >= p_desde)
     and (p_hasta is null or e.creado_en < p_hasta)
     and (p_antes_de is null or e.id < p_antes_de)
   order by e.id desc limit 100;
$$;

-- Permisos ---------------------------------------------------------------------------------------

revoke all on function moderacion.proteger_correccion(), moderacion.texto_publicado(text),
  moderacion.subasta_corregible(uuid), moderacion.huella_publicacion(public.productos),
  moderacion.ultima_correccion(uuid) from public, anon, authenticated, service_role;
-- correccion_publica corre con el rol que consulta.
grant execute on function moderacion.ultima_correccion(uuid) to anon, authenticated, service_role;

revoke all on function public.publicacion_admin(uuid),
  public.corregir_publicacion_admin(uuid, text, text, text, text, text[], text, text),
  public.correccion_publica(uuid) from public, anon, authenticated, service_role;
grant execute on function public.publicacion_admin(uuid),
  public.corregir_publicacion_admin(uuid, text, text, text, text, text[], text, text) to authenticated;
grant execute on function public.correccion_publica(uuid) to anon, authenticated, service_role;
