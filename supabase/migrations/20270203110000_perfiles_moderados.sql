-- Perfiles y tiendas: quitar una foto, corregir un nombre, ocultar una tienda y ocultar calificaciones.

alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr', 'verificacion', 'equipo',
    'live', 'live_producto', 'mensaje', 'apelacion', 'denuncia', 'silencio', 'perfil', 'tienda', 'calificacion'));

-- La base no mueve archivos: anota la foto y la tarea de cada minuto la copia a fotos-retiradas.
create table moderacion.fotos_retiradas (
  id uuid primary key default extensions.gen_random_uuid(),
  bucket text not null check (bucket in ('fotos-perfil', 'fotos-productos')),
  ruta text not null,
  usuario_id uuid not null references public.usuarios (id) on delete restrict,
  motivo text not null check (char_length(motivo) between 1 and 500),
  retirada_por uuid not null,
  en timestamptz not null default clock_timestamp(),
  copiada_en timestamptz,
  -- La copia se borró pasados los 90 días.
  borrada_en timestamptz
);
create index fotos_retiradas_usuario_idx on moderacion.fotos_retiradas (usuario_id, en desc);
create index fotos_retiradas_pendientes_idx on moderacion.fotos_retiradas (en) where copiada_en is null;

-- Lo que la persona no puede cambiar por unos días porque Remata lo cambió.
create table moderacion.perfil_bloqueos (
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  campo text not null check (campo in ('foto', 'nombre')),
  en timestamptz not null default clock_timestamp(),
  hasta timestamptz not null,
  motivo text not null check (char_length(motivo) between 1 and 500),
  por uuid not null,
  nombre_anterior text,
  nombre_nuevo text,
  primary key (usuario_id, campo)
);

create table moderacion.tiendas_ocultas (
  usuario_id uuid primary key references public.usuarios (id) on delete cascade,
  -- La dirección por la que se ocultó. Si la tienda tiene otra, está por revisar.
  slug text not null,
  motivo text not null check (char_length(motivo) between 1 and 500),
  por uuid not null,
  en timestamptz not null default clock_timestamp()
);

create table moderacion.calificaciones_ocultas (
  calificacion_id uuid primary key references public.calificaciones (id) on delete cascade,
  alcance text not null check (alcance in ('comentario', 'toda')),
  -- El original: en la tabla pública queda null mientras esté oculta.
  comentario text,
  motivo text not null check (char_length(motivo) between 1 and 500),
  por uuid not null,
  en timestamptz not null default clock_timestamp()
);

alter table moderacion.fotos_retiradas enable row level security;
alter table moderacion.perfil_bloqueos enable row level security;
alter table moderacion.tiendas_ocultas enable row level security;
alter table moderacion.calificaciones_ocultas enable row level security;
revoke all on moderacion.fotos_retiradas, moderacion.perfil_bloqueos, moderacion.tiendas_ocultas,
  moderacion.calificaciones_ocultas from public, anon, authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-retiradas', 'fotos-retiradas', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy fotos_retiradas_leer on storage.objects for select to authenticated using (
  bucket_id = 'fotos-retiradas' and (select moderacion.tiene_nivel('moderador')));

create function moderacion.foto_sin_copiar(p_bucket text, p_ruta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from moderacion.fotos_retiradas
                  where bucket = p_bucket and ruta = p_ruta and copiada_en is null);
$$;

-- Nadie borra desde la API una foto retirada antes de que el equipo tenga su copia.
create policy fotos_retiradas_conservar on storage.objects as restrictive for delete to authenticated using (
  not moderacion.foto_sin_copiar(bucket_id, name));

create function moderacion.retirar_foto(p_bucket text, p_ruta text, p_usuario_id uuid, p_motivo text) returns void
language sql set search_path = '' as $$
  insert into moderacion.fotos_retiradas (bucket, ruta, usuario_id, motivo, retirada_por)
  values (p_bucket, p_ruta, p_usuario_id, moderacion.limpiar_texto(p_motivo), (select auth.uid()));
$$;

-- Venga de donde venga el cambio. Quitarse la foto siempre se puede.
-- Corre después de usuarios_normalizar_datos_cuenta (orden alfabético), con nombre_completo ya armado.
create function moderacion.perfil_bloqueado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_hasta timestamptz;
begin
  if new.foto_perfil is not null and new.foto_perfil is distinct from old.foto_perfil then
    select hasta into v_hasta from moderacion.perfil_bloqueos
     where usuario_id = new.id and campo = 'foto' and hasta > now();
    if found then
      raise exception using errcode = '42501', hint = 'FOTO_BLOQUEADA', detail = to_jsonb(v_hasta) #>> '{}',
        message = 'Remata quitó tu foto: todavía no podés subir otra.';
    end if;
  end if;
  if moderacion.nombre_parejo(old.nombre) is distinct from moderacion.nombre_parejo(new.nombre)
     or moderacion.nombre_parejo(old.apellido) is distinct from moderacion.nombre_parejo(new.apellido)
     or moderacion.nombre_parejo(old.nombre_completo) is distinct from moderacion.nombre_parejo(new.nombre_completo) then
    select hasta into v_hasta from moderacion.perfil_bloqueos
     where usuario_id = new.id and campo = 'nombre' and hasta > now();
    if found then
      raise exception using errcode = '42501', hint = 'NOMBRE_BLOQUEADO', detail = to_jsonb(v_hasta) #>> '{}',
        message = 'Remata corrigió tu nombre: todavía no podés cambiarlo.';
    end if;
  end if;
  return new;
end;
$$;
create trigger usuarios_perfil_moderado before update on public.usuarios
  for each row execute function moderacion.perfil_bloqueado();

create function public.quitar_foto_perfil_admin(p_usuario_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_foto text;
  v_hasta timestamptz := clock_timestamp() + interval '7 days';
begin
  if v_error is not null then return v_error; end if;
  select foto_perfil into v_foto from public.usuarios where id = p_usuario_id for no key update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Cuenta no encontrada.'); end if;
  v_error := moderacion.bloqueo_sobre(p_usuario_id);
  if v_error is not null then return v_error; end if;
  if v_foto is null then return moderacion.error_live('SIN_FOTO', 'No tiene foto.'); end if;
  perform moderacion.retirar_foto('fotos-perfil', v_foto, p_usuario_id, p_motivo);
  update public.usuarios set foto_perfil = null where id = p_usuario_id;
  insert into moderacion.perfil_bloqueos (usuario_id, campo, hasta, motivo, por)
  values (p_usuario_id, 'foto', v_hasta, moderacion.limpiar_texto(p_motivo), (select auth.uid()))
  on conflict (usuario_id, campo) do update
    set en = clock_timestamp(), hasta = excluded.hasta, motivo = excluded.motivo, por = excluded.por;
  perform moderacion.registrar_evento(p_usuario_id, 'perfil', 'foto_quitada', p_motivo);
  return jsonb_build_object('ok', true, 'hasta', v_hasta);
end;
$$;

create function public.corregir_nombre_admin(p_usuario_id uuid, p_nombre text, p_apellido text, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  -- La misma regla que usuarios_nombre_chk y usuarios_apellido_chk.
  c_formato constant text := '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]([A-Za-zÁÉÍÓÚÜÑáéíóúüñ'' -]*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])?$';
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_nombre text := btrim(p_nombre);
  v_apellido text := btrim(p_apellido);
  v_usuario public.usuarios%rowtype;
  v_completo text;
  v_verificada boolean;
  v_hasta timestamptz := clock_timestamp() + interval '7 days';
begin
  if v_error is not null then return v_error; end if;
  -- El mismo candado que enviar_mensaje_live: no se cuela un mensaje con el nombre viejo.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.chat:' || p_usuario_id::text, 0));
  select * into v_usuario from public.usuarios where id = p_usuario_id for no key update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Cuenta no encontrada.'); end if;
  v_error := moderacion.bloqueo_sobre(p_usuario_id);
  if v_error is not null then return v_error; end if;
  if v_nombre is null or v_apellido is null
     or char_length(v_nombre) not between 2 and 40 or char_length(v_apellido) not between 2 and 40
     or v_nombre !~ c_formato or v_apellido !~ c_formato then
    return moderacion.error_live('NOMBRE_INVALIDO', 'Nombre y apellido: de 2 a 40 letras.');
  end if;
  if v_nombre is not distinct from v_usuario.nombre and v_apellido is not distinct from v_usuario.apellido then
    return moderacion.error_live('SIN_CAMBIOS', 'Es el mismo nombre.');
  end if;
  v_verificada := exists (select 1 from moderacion.verificaciones
                           where usuario_id = p_usuario_id and estado = 'verificada');

  -- El bloqueo anterior no frena a Remata.
  delete from moderacion.perfil_bloqueos where usuario_id = p_usuario_id and campo = 'nombre';
  update public.usuarios set nombre = v_nombre, apellido = v_apellido where id = p_usuario_id
  returning nombre_completo into v_completo;
  insert into moderacion.perfil_bloqueos (usuario_id, campo, hasta, motivo, por, nombre_anterior, nombre_nuevo)
  values (p_usuario_id, 'nombre', v_hasta, moderacion.limpiar_texto(p_motivo), (select auth.uid()),
    v_usuario.nombre_completo, v_completo);

  update public.live_mensajes set autor_nombre = moderacion.nombre_corto(p_usuario_id) where usuario_id = p_usuario_id;
  -- El catálogo de los lives también es público y guarda a quién le reservaron o vendieron.
  update public.live_productos lp set comprador_nombre = moderacion.nombre_corto(p_usuario_id)
   where lp.comprador_nombre is not null
     and lp.id in (select live_producto_id from public.live_reservas where comprador_id = p_usuario_id)
     and p_usuario_id = (select r.comprador_id from public.live_reservas r where r.live_producto_id = lp.id
           order by (r.estado = 'pagada') desc, (r.estado = 'abierta') desc, r.created_at desc limit 1);

  perform moderacion.registrar_evento(p_usuario_id, 'perfil', 'nombre_corregido', p_motivo);
  return jsonb_build_object('ok', true, 'nombre', v_completo, 'hasta', v_hasta,
    'perdio_verificacion', v_verificada and not exists (select 1 from moderacion.verificaciones
      where usuario_id = p_usuario_id and estado = 'verificada'));
end;
$$;

-- Para la tarea de cada minuto. Orden: copiar a ruta_copia, borrar la pública si borrar_publica y confirmar.
-- Si la pública ya no está pero la copia sí, se confirma.
create function public.tomar_fotos_retiradas(p_limite integer default 100)
returns table(id uuid, bucket text, ruta text, ruta_copia text, borrar_publica boolean)
language sql stable security definer set search_path = '' as $$
  select f.id, f.bucket, f.ruta, f.id::text || '/' || f.ruta,
         case f.bucket
           when 'fotos-perfil' then not exists (select 1 from public.usuarios u where u.foto_perfil = f.ruta)
           -- Por el UUID, como fotos_producto_huerfanas.
           else not exists (select 1 from public.productos p where strpos(lower(p.fotos::text), coalesce(
                  substring(lower(f.ruta) from '([0-9a-f-]{36})\.[a-z]+$'), lower(f.ruta))) > 0)
         end
    from moderacion.fotos_retiradas f
   where f.copiada_en is null
   order by f.en, f.id
   limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;

create function public.confirmar_foto_retirada(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update moderacion.fotos_retiradas set copiada_en = coalesce(copiada_en, clock_timestamp()) where id = p_id;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Foto no encontrada.'); end if;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.fotos_retiradas_vencidas(p_limite integer default 100)
returns table(id uuid, ruta_copia text)
language sql stable security definer set search_path = '' as $$
  select f.id, f.id::text || '/' || f.ruta from moderacion.fotos_retiradas f
   where f.copiada_en is not null and f.borrada_en is null and f.en < now() - interval '90 days'
   order by f.en, f.id
   limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;

create function public.confirmar_foto_retirada_borrada(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update moderacion.fotos_retiradas set borrada_en = coalesce(borrada_en, clock_timestamp())
   where id = p_id and copiada_en is not null and en < now() - interval '90 days';
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Foto no encontrada.'); end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Igual que antes, sin las retiradas que todavía no se copiaron.
create or replace function public.fotos_producto_huerfanas(p_limite integer default 100) returns setof text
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
     and not moderacion.foto_sin_copiar('fotos-productos', v.name)
   order by v.created_at
   limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;

-- Lo que ya existía, más las fotos retiradas.
create or replace function moderacion.avisar_limpieza_pagos() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secreto text;
begin
  if not exists (select 1 from public.fotos_qr_para_borrar(1))
    and not exists (select 1 from public.evidencia_huerfana(1))
    and not exists (select 1 from public.verificaciones_para_borrar(1))
    and not exists (select 1 from public.apelaciones_huerfanas(1))
    and not exists (select 1 from moderacion.apelaciones_por_avisar())
    and not exists (select 1 from public.tomar_fotos_retiradas(1))
    and not exists (select 1 from public.fotos_retiradas_vencidas(1)) then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'pagos_limpieza_url';
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'pagos_limpieza_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secreto, '') = '' then return; end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secreto),
    timeout_milliseconds := 10000
  );
exception when others then
  -- Solo el SQLSTATE: el mensaje podría traer la URL o el secreto.
  raise warning 'avisar_limpieza_pagos: SQLSTATE %', sqlstate;
end;
$$;

-- Tiendas ----------------------------------------------------------------------------------------

create function moderacion.puede_ver_tienda(p_usuario_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_usuario_id = (select auth.uid())
    or not exists (select 1 from moderacion.tiendas_ocultas where usuario_id = p_usuario_id)
    or moderacion.tiene_nivel('moderador');
$$;
create policy tienda_oculta on public.tiendas as restrictive for select to anon, authenticated
  using (moderacion.puede_ver_tienda(usuario_id));

-- Una tienda oculta no se lee, pero su dirección sigue ocupada.
create function public.tienda_disponible(p_slug text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.tiendas
                      where slug = lower(btrim(p_slug)) and usuario_id is distinct from (select auth.uid()));
$$;

create function public.ocultar_tienda_admin(p_usuario_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_slug text;
begin
  if v_error is not null then return v_error; end if;
  select slug into v_slug from public.tiendas where usuario_id = p_usuario_id for no key update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'No tiene tienda.'); end if;
  v_error := moderacion.bloqueo_sobre(p_usuario_id);
  if v_error is not null then return v_error; end if;
  -- Oculta y con otra dirección se puede volver a ocultar: es rechazar la nueva.
  if exists (select 1 from moderacion.tiendas_ocultas where usuario_id = p_usuario_id and slug = v_slug) then
    return moderacion.error_live('YA_OCULTA', 'Ya está oculta.');
  end if;
  insert into moderacion.tiendas_ocultas (usuario_id, slug, motivo, por)
  values (p_usuario_id, v_slug, moderacion.limpiar_texto(p_motivo), (select auth.uid()))
  on conflict (usuario_id) do update
    set slug = excluded.slug, motivo = excluded.motivo, por = excluded.por, en = clock_timestamp();
  perform moderacion.registrar_evento(p_usuario_id, 'tienda', 'tienda_ocultada', p_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

create function public.mostrar_tienda_admin(p_usuario_id uuid, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := coalesce(nullif(moderacion.limpiar_texto(p_motivo), ''), 'Se volvió a mostrar la tienda.');
  v_error jsonb := moderacion.tomar_accion_contenido(v_motivo);
begin
  if v_error is not null then return v_error; end if;
  perform 1 from public.tiendas where usuario_id = p_usuario_id for no key update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'No tiene tienda.'); end if;
  v_error := moderacion.bloqueo_sobre(p_usuario_id);
  if v_error is not null then return v_error; end if;
  delete from moderacion.tiendas_ocultas where usuario_id = p_usuario_id;
  if not found then
    if (select accion from moderacion.eventos where objetivo_id = p_usuario_id and objetivo_tipo = 'tienda'
         order by id desc limit 1) = 'tienda_mostrada' then
      return jsonb_build_object('ok', true);
    end if;
    return moderacion.error_live('ESTADO_INVALIDO', 'Esta tienda no está oculta.');
  end if;
  perform moderacion.registrar_evento(p_usuario_id, 'tienda', 'tienda_mostrada', v_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

-- Ocultas que ya cambiaron la dirección.
create function public.tiendas_por_revisar_admin() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'tiendas', coalesce((
    select jsonb_agg(jsonb_build_object('usuario_id', o.usuario_id, 'nombre', u.nombre_completo, 'slug', t.slug,
             'slug_anterior', o.slug, 'motivo', o.motivo, 'desde', t.updated_at) order by t.updated_at, o.usuario_id)
      from moderacion.tiendas_ocultas o
      join public.tiendas t on t.usuario_id = o.usuario_id
      join public.usuarios u on u.id = o.usuario_id
     where t.slug <> o.slug and o.usuario_id <> (select auth.uid())
  ), '[]'::jsonb));
end;
$$;

-- Calificaciones ---------------------------------------------------------------------------------

create function moderacion.calificacion_visible(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from moderacion.calificaciones_ocultas where calificacion_id = p_id and alcance = 'toda')
    or moderacion.tiene_nivel('moderador');
$$;
create policy calificacion_oculta on public.calificaciones as restrictive for select to anon, authenticated
  using (autor_id = (select auth.uid()) or moderacion.calificacion_visible(id));

create function public.ocultar_calificacion_admin(p_calificacion_id uuid, p_alcance text, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_accion_contenido(p_motivo);
  v_c public.calificaciones%rowtype;
  v_o moderacion.calificaciones_ocultas%rowtype;
  v_comentario text;
begin
  if v_error is not null then return v_error; end if;
  if p_alcance is null or p_alcance not in ('comentario', 'toda') then
    return moderacion.error_live('ALCANCE_INVALIDO', 'Elegí qué ocultar.');
  end if;
  select * into v_c from public.calificaciones where id = p_calificacion_id for update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Calificación no encontrada.'); end if;
  if v_c.destinatario_id = (select auth.uid()) then
    return moderacion.error_live('ES_PROPIA', 'No podés actuar sobre lo tuyo.');
  end if;
  v_error := moderacion.bloqueo_sobre(v_c.autor_id);
  if v_error is not null then return v_error; end if;
  select * into v_o from moderacion.calificaciones_ocultas where calificacion_id = v_c.id;
  if v_o.alcance = p_alcance then return moderacion.error_live('YA_OCULTA', 'Ya está oculta.'); end if;
  v_comentario := coalesce(v_o.comentario, v_c.comentario);
  if p_alcance = 'comentario' and coalesce(moderacion.limpiar_texto(v_comentario), '') = '' then
    return moderacion.error_live('SIN_COMENTARIO', 'Esta calificación no tiene comentario.');
  end if;
  insert into moderacion.calificaciones_ocultas (calificacion_id, alcance, comentario, motivo, por)
  values (v_c.id, p_alcance, v_comentario, moderacion.limpiar_texto(p_motivo), (select auth.uid()))
  on conflict (calificacion_id) do update
    set alcance = excluded.alcance, motivo = excluded.motivo, por = excluded.por, en = clock_timestamp();
  update public.calificaciones set comentario = null where id = v_c.id;
  perform moderacion.registrar_evento(v_c.id, 'calificacion', 'calificacion_ocultada', p_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

create function public.mostrar_calificacion_admin(p_calificacion_id uuid, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := coalesce(nullif(moderacion.limpiar_texto(p_motivo), ''), 'Se volvió a mostrar la calificación.');
  v_error jsonb := moderacion.tomar_accion_contenido(v_motivo);
  v_c public.calificaciones%rowtype;
  v_o moderacion.calificaciones_ocultas%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_c from public.calificaciones where id = p_calificacion_id for update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Calificación no encontrada.'); end if;
  if v_c.destinatario_id = (select auth.uid()) then
    return moderacion.error_live('ES_PROPIA', 'No podés actuar sobre lo tuyo.');
  end if;
  v_error := moderacion.bloqueo_sobre(v_c.autor_id);
  if v_error is not null then return v_error; end if;
  delete from moderacion.calificaciones_ocultas where calificacion_id = v_c.id returning * into v_o;
  if v_o.calificacion_id is null then
    if (select accion from moderacion.eventos where objetivo_id = v_c.id order by id desc limit 1)
         = 'calificacion_mostrada' then
      return jsonb_build_object('ok', true);
    end if;
    return moderacion.error_live('ESTADO_INVALIDO', 'Esta calificación no está oculta.');
  end if;
  update public.calificaciones set comentario = v_o.comentario where id = v_c.id;
  perform moderacion.registrar_evento(v_c.id, 'calificacion', 'calificacion_mostrada', v_motivo);
  return jsonb_build_object('ok', true);
end;
$$;

-- Las que recibió una persona, con lo oculto incluido.
create function public.calificaciones_admin(p_usuario_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_total integer;
  v_promedio numeric;
begin
  if not moderacion.tiene_nivel('moderador') then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  if p_usuario_id = (select auth.uid()) then
    return moderacion.error_live('ES_PROPIA', 'No podés actuar sobre lo tuyo.');
  end if;
  if not exists (select 1 from public.usuarios where id = p_usuario_id) then
    return moderacion.error_live('NO_ENCONTRADA', 'Cuenta no encontrada.');
  end if;
  select count(*), round(avg(c.puntaje)::numeric, 1) into v_total, v_promedio
    from public.calificaciones c
   where c.destinatario_id = p_usuario_id and not exists (select 1 from moderacion.calificaciones_ocultas o
           where o.calificacion_id = c.id and o.alcance = 'toda');
  return jsonb_build_object('ok', true, 'promedio', v_promedio, 'total', v_total, 'calificaciones', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'puntaje', c.puntaje,
             'comentario', coalesce(o.comentario, c.comentario),
             'autor', jsonb_build_object('id', u.id, 'nombre', u.nombre_completo),
             'titulo', coalesce((select p.titulo from public.subastas s join public.productos p on p.id = s.producto_id
                                  where s.id::text = c.orden_id), 'Producto'),
             'creado_en', c.created_at,
             'oculta', case when o.calificacion_id is not null then jsonb_build_object('alcance', o.alcance,
               'motivo', o.motivo, 'en', o.en,
               -- Quien la escribió puede ser del equipo: no lee quién la ocultó.
               'por', (select nombre_completo from public.usuarios where id = o.por and c.autor_id <> (select auth.uid()))) end)
           order by c.created_at desc, c.id)
      from (select * from public.calificaciones where destinatario_id = p_usuario_id
             order by created_at desc, id limit 50) c
      join public.usuarios u on u.id = c.autor_id
      left join moderacion.calificaciones_ocultas o on o.calificacion_id = c.id
  ), '[]'::jsonb));
end;
$$;

-- Lo que ya existía, sin contar las ocultas por completo.
create or replace function public.obtener_reputacion(p_usuario_id uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_promedio numeric;
  v_total_calificaciones int;
  v_total_ventas int;
  v_total_compras int;
  v_disputas int;
  v_insignia text;
  v_es_verificado boolean;
  v_recientes json;
begin
  -- Promedio y total de calificaciones recibidas
  select
    coalesce(round(avg(puntaje)::numeric, 1), 0),
    count(*)
  into v_promedio, v_total_calificaciones
  from public.calificaciones c
  where destinatario_id = p_usuario_id
    and not exists (select 1 from moderacion.calificaciones_ocultas o
                     where o.calificacion_id = c.id and o.alcance = 'toda');

  -- Total ventas = subastas finalizadas como vendedor
  select count(*)
  into v_total_ventas
  from public.subastas s
  where vendedor_id = p_usuario_id
    and estado = 'finalizada'
    and not exists (select 1 from public.ordenes o
                     where o.subasta_id = s.id and o.motivo_cancelacion = 'sin_pago');

  -- Total compras = subastas ganadas como comprador
  select count(*)
  into v_total_compras
  from public.subastas s
  where ganador_id = p_usuario_id
    and estado = 'finalizada'
    and not exists (select 1 from public.ordenes o
                     where o.subasta_id = s.id and o.motivo_cancelacion = 'sin_pago');

  -- Disputas (placeholder — siempre 0 hasta que exista sistema de disputas)
  v_disputas := 0;

  -- Insignia por ventas
  v_insignia := case
    when v_total_ventas >= 100 then 'elite'
    when v_total_ventas >= 50  then 'premium'
    when v_total_ventas >= 20  then 'destacado'
    when v_total_ventas >= 5   then 'activo'
    else 'nuevo'
  end;

  -- Verificación automática: 5+ ventas, 0 disputas, rating >= 4.0
  v_es_verificado := (
    v_total_ventas >= 5
    and v_disputas = 0
    and (v_total_calificaciones = 0 or v_promedio >= 4.0)
  );

  -- Últimas 8 calificaciones con datos del autor y del producto
  select coalesce(json_agg(row_to_json(r)), '[]'::json)
  into v_recientes
  from (
    select
      c.id,
      c.orden_id,
      c.autor_id,
      u.nombre_completo as autor_nombre,
      c.destinatario_id,
      c.puntaje,
      c.comentario,
      -- Buscar título del producto vía la subasta
      coalesce(
        (select p.titulo from public.productos p
         join public.subastas s on s.producto_id = p.id
         where s.id::text = c.orden_id
         limit 1),
        'Producto'
      ) as producto_titulo,
      c.created_at as creada_en
    from public.calificaciones c
    join public.usuarios u on u.id = c.autor_id
    where c.destinatario_id = p_usuario_id
      and not exists (select 1 from moderacion.calificaciones_ocultas o
                       where o.calificacion_id = c.id and o.alcance = 'toda')
    order by c.created_at desc
    limit 8
  ) r;

  return json_build_object(
    'usuarioId', p_usuario_id,
    'promedioCalificacion', case when v_total_calificaciones = 0 then null else v_promedio end,
    'totalCalificaciones', v_total_calificaciones,
    'totalVentas', v_total_ventas,
    'totalCompras', v_total_compras,
    'insignia', v_insignia,
    'esVerificado', v_es_verificado,
    'calificacionesRecientes', v_recientes
  );
end;
$$;

-- La persona afectada: lo vigente, sin decir quién -----------------------------------------------

create function public.mi_perfil_moderado() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
begin
  if v_yo is null then return moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.'); end if;
  return jsonb_build_object('ok', true,
    'foto', (select jsonb_build_object('motivo', motivo, 'hasta', hasta, 'en', en) from moderacion.perfil_bloqueos
              where usuario_id = v_yo and campo = 'foto' and hasta > now()),
    'nombre', (select jsonb_build_object('motivo', motivo, 'hasta', hasta, 'en', en, 'nombre_nuevo', nombre_nuevo)
                 from moderacion.perfil_bloqueos where usuario_id = v_yo and campo = 'nombre' and hasta > now()),
    'tienda', (select jsonb_build_object('motivo', o.motivo, 'en', o.en, 'slug', t.slug, 'por_revisar', t.slug <> o.slug)
                 from moderacion.tiendas_ocultas o join public.tiendas t on t.usuario_id = o.usuario_id
                where o.usuario_id = v_yo));
end;
$$;

create function public.mis_calificaciones_ocultas() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := (select auth.uid());
begin
  if v_yo is null then return moderacion.error_live('NO_AUTORIZADO', 'Necesitás iniciar sesión.'); end if;
  return jsonb_build_object('ok', true, 'calificaciones', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'orden_id', c.orden_id, 'alcance', o.alcance,
             'comentario', o.comentario, 'puntaje', c.puntaje, 'motivo', o.motivo, 'en', o.en) order by o.en desc, c.id)
      from moderacion.calificaciones_ocultas o join public.calificaciones c on c.id = o.calificacion_id
     where c.autor_id = v_yo
  ), '[]'::jsonb));
end;
$$;

-- Panel ------------------------------------------------------------------------------------------

-- Los perfiles, tiendas y calificaciones tienen tipo propio: Pagos y soporte no los ve.
create or replace function moderacion.historial_visible(p_tipo text) returns boolean
language sql stable set search_path = '' as $$
  select (moderacion.tiene_nivel('pagos') and p_tipo not in ('denuncia', 'silencio', 'perfil', 'tienda', 'calificacion'))
    or (moderacion.tiene_nivel('moderador')
      and p_tipo in ('cuenta', 'publicacion', 'subasta', 'equipo', 'live', 'live_producto', 'mensaje', 'apelacion',
        'denuncia', 'silencio', 'perfil', 'tienda', 'calificacion'));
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
     and (p_persona is null or e.actor_id = p_persona)
     and (p_accion is null or e.accion = p_accion)
     and (p_desde is null or e.creado_en >= p_desde)
     and (p_hasta is null or e.creado_en < p_hasta)
     and (p_antes_de is null or e.id < p_antes_de)
   order by e.id desc limit 100;
$$;

create or replace function public.cuenta_admin(p_usuario_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_usuario public.usuarios%rowtype;
  v_estado text;
  v_equipo boolean;
  v_propia boolean := p_usuario_id = (select auth.uid());
  v_ajena boolean;
  v_motivo record;
  v_ve_contenido boolean;
  v_silencio moderacion.silencios;
begin
  if not (moderacion.tiene_nivel('moderador') or moderacion.tiene_nivel('pagos')) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  select * into v_usuario from public.usuarios where id = p_usuario_id;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Cuenta no encontrada.'); end if;
  v_estado := coalesce((select estado from moderacion.cuentas where usuario_id = p_usuario_id), 'habilitada');
  v_equipo := moderacion.es_del_equipo(p_usuario_id);
  v_ajena := not v_propia and not v_equipo;
  v_ve_contenido := not v_propia and moderacion.tiene_nivel('moderador');
  if v_ve_contenido then
    select * into v_silencio from moderacion.silencios s
     where s.id = (select c.id from moderacion.silencios c
       where c.usuario_id = p_usuario_id and c.levantado_en is null
         and (c.hasta > clock_timestamp()
           or exists (select 1 from public.lives l where l.id = c.live_id and l.estado <> 'finalizado'))
       order by (c.live_id is null) desc, c.hasta desc, c.desde desc limit 1);
  end if;
  select e.motivo, e.creado_en, u.nombre_completo as por into v_motivo
    from moderacion.eventos e left join public.usuarios u on u.id = e.actor_id
   where v_estado <> 'habilitada' and e.objetivo_id = p_usuario_id and e.objetivo_tipo = 'cuenta'
   order by e.id desc limit 1;

  return jsonb_build_object('ok', true,
    'cuenta', jsonb_build_object(
      'id', v_usuario.id, 'nombre', v_usuario.nombre_completo, 'usuario', v_usuario.nombre_usuario,
      'celular', '+591 ' || left(v_usuario.telefono, 1) || '•• ••• ' || right(v_usuario.telefono, 2),
      'verificada', exists (select 1 from moderacion.verificaciones where usuario_id = p_usuario_id and estado = 'verificada'),
      'ventas', (select count(*) from public.ordenes where vendedor_id = p_usuario_id and estado <> 'cancelada'),
      'publicaciones_activas', (select count(*) from public.subastas s
                                 where s.vendedor_id = p_usuario_id and s.estado = 'activa' and s.finaliza_en > now()
                                   and moderacion.sin_pausa(null, s.id)),
      'publicaciones_total', (select count(*) from public.subastas where vendedor_id = p_usuario_id),
      'estado', v_estado, 'motivo', v_motivo.motivo, 'motivo_por', v_motivo.por, 'motivo_en', v_motivo.creado_en,
      'es_propia', v_propia, 'es_del_equipo', v_equipo,
      'niveles', coalesce((select to_jsonb(niveles) from moderacion.administradores where usuario_id = p_usuario_id), '[]'::jsonb),
      -- Las mismas reglas que aplica moderar_cuenta.
      'puede_revisar', v_ajena and v_estado = 'habilitada' and moderacion.tiene_nivel('moderador'),
      'puede_banear', v_ajena and v_estado <> 'baneada' and moderacion.tiene_nivel('dueno'),
      'puede_reactivar', v_ajena and ((v_estado = 'en_revision' and moderacion.tiene_nivel('moderador'))
        or (v_estado = 'baneada' and moderacion.tiene_nivel('dueno'))))
    -- Solo quien puede verlos recibe estas claves.
    || case when v_ve_contenido then jsonb_build_object(
      'silencio', case when v_silencio.id is not null then jsonb_build_object('id', v_silencio.id,
        'alcance', case when v_silencio.live_id is null then 'todos' else 'live' end,
        'live_titulo', (select titulo from public.lives where id = v_silencio.live_id),
        'desde', v_silencio.desde, 'hasta', v_silencio.hasta, 'motivo', v_silencio.motivo,
        'por', (select nombre_completo from public.usuarios where id = v_silencio.silenciado_por)) end,
      'silencios_30d', (select count(*) from moderacion.silencios
        where usuario_id = p_usuario_id and not reemplazado and desde > now() - interval '30 days'),
      'foto', v_usuario.foto_perfil,
      'foto_bloqueada_hasta', (select hasta from moderacion.perfil_bloqueos
        where usuario_id = p_usuario_id and campo = 'foto' and hasta > now()),
      'nombre_bloqueado_hasta', (select hasta from moderacion.perfil_bloqueos
        where usuario_id = p_usuario_id and campo = 'nombre' and hasta > now()),
      'tienda', (select jsonb_build_object('slug', t.slug, 'oculta_en', o.en, 'motivo', o.motivo,
          'por', (select nombre_completo from public.usuarios where id = o.por),
          'por_revisar', coalesce(t.slug <> o.slug, false), 'slug_anterior', o.slug)
        from public.tiendas t left join moderacion.tiendas_ocultas o on o.usuario_id = t.usuario_id
        where t.usuario_id = p_usuario_id),
      'fotos_retiradas', coalesce((select jsonb_agg(jsonb_build_object('ruta', f.ruta,
            'ruta_copia', f.id::text || '/' || f.ruta, 'en', f.en, 'motivo', f.motivo,
            'por', (select nombre_completo from public.usuarios where id = f.retirada_por),
            'copiada', f.copiada_en is not null) order by f.en desc, f.id)
          from (select * from moderacion.fotos_retiradas
                 where usuario_id = p_usuario_id and bucket = 'fotos-perfil' and borrada_en is null
                 order by en desc, id limit 10) f), '[]'::jsonb))
      else '{}'::jsonb end,
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'accion', h.accion, 'motivo', h.motivo,
               'actor_nombre', h.nombre_completo, 'creado_en', h.creado_en) order by h.id desc)
        from (select e.id, e.accion, e.motivo, u.nombre_completo, e.creado_en
                from moderacion.eventos e left join public.usuarios u on u.id = e.actor_id
               where (e.objetivo_id = p_usuario_id and (e.objetivo_tipo in ('cuenta', 'equipo', 'apelacion')
                       or (v_ve_contenido and e.objetivo_tipo in ('silencio', 'perfil', 'tienda'))))
                  -- Las calificaciones que escribió y le ocultaron.
                  or (v_ve_contenido and e.objetivo_tipo = 'calificacion' and e.objetivo_id in
                       (select c.id from public.calificaciones c where c.autor_id = p_usuario_id))
               order by e.id desc limit 50) h
    ), '[]'::jsonb));
end;
$$;

create or replace function public.pendientes_admin() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_moderador boolean := moderacion.tiene_nivel('moderador');
  v_pagos boolean := moderacion.tiene_nivel('pagos');
  v_r jsonb := jsonb_build_object('ok', true);
begin
  if not (v_moderador or v_pagos) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  if v_pagos then
    v_r := v_r || jsonb_build_object(
      'casos', (select jsonb_build_object('total', count(*),
                  'reclamos', count(*) filter (where c->>'tipo' = 'reclamo'),
                  'devoluciones', count(*) filter (where c->>'tipo' = 'devolucion'),
                  'otros', count(*) filter (where c->>'tipo' not in ('reclamo', 'devolucion')))
                  from jsonb_array_elements(public.casos_remata()->'casos') c),
      'qr', (select jsonb_build_object('total', count(*), 'desde', min(q.enviado_en))
               from public.qr_vendedor q join public.usuarios u on u.id = q.vendedor_id
              where q.estado = 'en_revision'),
      'identidades', (select jsonb_build_object('total', count(*), 'desde', min(v.enviado_en))
                        from moderacion.verificaciones v join public.usuarios u on u.id = v.usuario_id
                       where v.estado = 'en_revision'));
  end if;
  if v_moderador then
    v_r := v_r || jsonb_build_object(
      'cuentas_en_revision', (select count(*) from moderacion.cuentas c join public.usuarios u on u.id = c.usuario_id
                               where c.estado = 'en_revision'),
      'apelaciones', (select jsonb_build_object('total', count(*), 'desde', min(a.creado_en))
                        from moderacion.apelaciones a
                       where a.resultado is null and moderacion.estado_apelacion(a) = 'pendiente'),
      'denuncias', (select jsonb_build_object('total', count(distinct (d.tipo, d.objetivo_id)), 'desde', min(d.creado_en))
                      from moderacion.denuncias d
                     where d.resolucion_id is null and d.denunciado_id <> (select auth.uid())),
      'tiendas', (select jsonb_build_object('total', count(*), 'desde', min(t.updated_at))
                    from moderacion.tiendas_ocultas o join public.tiendas t on t.usuario_id = o.usuario_id
                   where t.slug <> o.slug and o.usuario_id <> (select auth.uid())),
      'cierres_fallidos', (select count(*) from moderacion.cierres_fallidos c
                             join public.subastas s on s.id = c.subasta_id
                             join public.productos p on p.id = s.producto_id));
  end if;
  return v_r;
end;
$$;

-- Permisos ---------------------------------------------------------------------------------------

revoke all on function moderacion.foto_sin_copiar(text, text), moderacion.retirar_foto(text, text, uuid, text),
  moderacion.perfil_bloqueado(), moderacion.puede_ver_tienda(uuid), moderacion.calificacion_visible(uuid)
  from public, anon, authenticated, service_role;
-- Las políticas las evalúan con el rol que consulta.
grant execute on function moderacion.foto_sin_copiar(text, text) to authenticated;
grant execute on function moderacion.puede_ver_tienda(uuid), moderacion.calificacion_visible(uuid)
  to anon, authenticated, service_role;

revoke all on function public.quitar_foto_perfil_admin(uuid, text), public.corregir_nombre_admin(uuid, text, text, text),
  public.ocultar_tienda_admin(uuid, text), public.mostrar_tienda_admin(uuid, text), public.tiendas_por_revisar_admin(),
  public.ocultar_calificacion_admin(uuid, text, text), public.mostrar_calificacion_admin(uuid, text),
  public.calificaciones_admin(uuid), public.mi_perfil_moderado(), public.mis_calificaciones_ocultas(),
  public.tienda_disponible(text), public.tomar_fotos_retiradas(integer), public.confirmar_foto_retirada(uuid),
  public.fotos_retiradas_vencidas(integer), public.confirmar_foto_retirada_borrada(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.quitar_foto_perfil_admin(uuid, text), public.corregir_nombre_admin(uuid, text, text, text),
  public.ocultar_tienda_admin(uuid, text), public.mostrar_tienda_admin(uuid, text), public.tiendas_por_revisar_admin(),
  public.ocultar_calificacion_admin(uuid, text, text), public.mostrar_calificacion_admin(uuid, text),
  public.calificaciones_admin(uuid), public.mi_perfil_moderado(), public.mis_calificaciones_ocultas(),
  public.tienda_disponible(text) to authenticated;
grant execute on function public.tomar_fotos_retiradas(integer), public.confirmar_foto_retirada(uuid),
  public.fotos_retiradas_vencidas(integer), public.confirmar_foto_retirada_borrada(uuid) to service_role;
