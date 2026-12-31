-- "Verificado por Remata": carnet de los dos lados y selfie, que revisa quien administra.
-- Orden de candados: moderación, fila de la persona en usuarios, pedido, carnet.
-- El candado por persona es su fila: un cambio de nombre ya la toma antes de disparar su trigger.
-- No depende de que los pagos estén activos.

create table moderacion.verificaciones (
  id uuid primary key default extensions.gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete restrict,
  estado text not null default 'en_revision'
    check (estado in ('en_revision', 'verificada', 'rechazada', 'quitada', 'cancelada')),
  -- El nombre tal como estaba al enviar.
  nombre text not null,
  apellido text not null,
  nombre_completo text not null,
  -- Motivo del rechazo o de la quita.
  motivo text,
  -- HMAC del número de carnet: el número no se guarda.
  huella text,
  enviado_en timestamptz not null default clock_timestamp(),
  decidido_en timestamptz,
  decidido_por uuid,
  check (huella is null or estado = 'verificada')
);
create index verificaciones_usuario_idx on moderacion.verificaciones (usuario_id, enviado_en desc);
create unique index verificaciones_una_en_revision on moderacion.verificaciones (usuario_id)
  where estado = 'en_revision';
create unique index verificaciones_una_vigente on moderacion.verificaciones (usuario_id)
  where estado = 'verificada';
create unique index verificaciones_huella_activa on moderacion.verificaciones (huella)
  where estado = 'verificada';

create table moderacion.verificacion_fotos (
  path text primary key,
  verificacion_id uuid not null references moderacion.verificaciones (id) on delete restrict,
  tipo text not null check (tipo in ('anverso', 'reverso', 'selfie')),
  -- Desde que se descarta nadie la lee y queda para borrar.
  descartada_en timestamptz,
  borrada_en timestamptz,
  unique (verificacion_id, tipo)
);

create table moderacion.verificacion_aperturas (
  id bigint generated always as identity primary key,
  path text not null references moderacion.verificacion_fotos (path),
  admin_id uuid not null,
  abierta_en timestamptz not null,
  vence_en timestamptz not null
);
create index verificacion_aperturas_path_idx on moderacion.verificacion_aperturas (path, admin_id);

create table moderacion.verificacion_clave (
  id boolean primary key default true check (id),
  clave bytea not null default extensions.gen_random_bytes(32)
);
insert into moderacion.verificacion_clave default values;

alter table moderacion.verificaciones enable row level security;
alter table moderacion.verificacion_fotos enable row level security;
alter table moderacion.verificacion_aperturas enable row level security;
alter table moderacion.verificacion_clave enable row level security;
revoke all on moderacion.verificaciones, moderacion.verificacion_fotos, moderacion.verificacion_aperturas,
  moderacion.verificacion_clave from public, anon, authenticated, service_role;
revoke all on sequence moderacion.verificacion_aperturas_id_seq from public, anon, authenticated, service_role;

alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr', 'verificacion'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('verificaciones', 'verificaciones', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Sin políticas de UPDATE ni DELETE: nadie pisa, mueve ni borra una foto.
create policy verificaciones_subir on storage.objects for insert to authenticated with check (
  bucket_id = 'verificaciones' and (select public.mi_cuenta_remata_habilitada())
  and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'));

create function moderacion.validar_imagen_verificacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := split_part(new.name, '/', 1);
begin
  -- Carpeta ajena: la rechaza la política; un error distinto acá delataría cómo está la otra cuenta.
  if current_setting('role', true) in ('anon', 'authenticated')
     and v_usuario is distinct from (select auth.uid())::text then
    return new;
  end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if exists (select 1 from moderacion.cuentas where usuario_id::text = v_usuario)
     or not exists (select 1 from auth.users a join public.usuarios u on u.id = a.id
                     where a.id::text = v_usuario and a.phone_confirmed_at is not null)
     or exists (select 1 from moderacion.verificacion_fotos where path = new.name) then
    raise exception 'No podés subir esta foto.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('remata.fotos.verificacion:' || v_usuario, 0));
  if (select count(*) from storage.objects
       where bucket_id = new.bucket_id and name like v_usuario || '/%' and name <> new.name
         and created_at > clock_timestamp() - interval '24 hours') >= 30 then
    raise exception 'Llegaste al límite de fotos por hoy.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger validar_imagen_verificacion before insert on storage.objects
for each row when (new.bucket_id = 'verificaciones')
execute function moderacion.validar_imagen_verificacion();

-- Para comparar nombres sin que los espacios cuenten.
create function moderacion.nombre_parejo(p_texto text) returns text
language sql immutable set search_path = ''
as $$ select regexp_replace(moderacion.limpiar_texto(p_texto), '\s+', ' ', 'g'); $$;

create function moderacion.descartar_fotos_verificacion(p_id uuid) returns void
language sql set search_path = ''
as $$
  update moderacion.verificacion_fotos set descartada_en = clock_timestamp()
   where verificacion_id = p_id and descartada_en is null;
$$;

create function moderacion.cancelar_pedido_verificacion(p_usuario_id uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  update moderacion.verificaciones set estado = 'cancelada'
   where usuario_id = p_usuario_id and estado = 'en_revision'
  returning id into v_id;
  if found then perform moderacion.descartar_fotos_verificacion(v_id); end if;
end;
$$;

-- Venga de donde venga el cambio. Sin lista de columnas: nombre_completo lo puede cambiar otro trigger.
create function moderacion.verificacion_por_nombre() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if moderacion.nombre_parejo(old.nombre) = moderacion.nombre_parejo(new.nombre)
     and moderacion.nombre_parejo(old.apellido) = moderacion.nombre_parejo(new.apellido)
     and moderacion.nombre_parejo(old.nombre_completo) = moderacion.nombre_parejo(new.nombre_completo) then
    return null;
  end if;
  perform moderacion.cancelar_pedido_verificacion(new.id);
  update moderacion.verificaciones set estado = 'cancelada', huella = null
   where usuario_id = new.id and estado = 'verificada';
  return null;
end;
$$;
create trigger verificacion_por_nombre after update on public.usuarios
for each row execute function moderacion.verificacion_por_nombre();

-- La insignia de una cuenta suspendida solo se oculta; el pedido pendiente se cancela.
create function moderacion.verificacion_por_suspension() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform moderacion.cancelar_pedido_verificacion(new.usuario_id);
  return null;
end;
$$;
create trigger verificacion_por_suspension after insert or update of estado on moderacion.cuentas
for each row execute function moderacion.verificacion_por_suspension();

-- Por qué esta persona no puede enviar, sin contar el estado de su pedido.
create function moderacion.traba_verificacion(p_usuario_id uuid) returns text
language sql stable set search_path = ''
as $$
  select case
    when exists (select 1 from moderacion.cuentas where usuario_id = p_usuario_id) then 'CUENTA_RESTRINGIDA'
    when not exists (select 1 from auth.users where id = p_usuario_id and phone_confirmed_at is not null)
      then 'SIN_CELULAR'
    when not exists (select 1 from public.usuarios where id = p_usuario_id
                       and nombre is not null and apellido is not null) then 'FALTAN_DATOS'
    when (select count(*) from moderacion.verificaciones where usuario_id = p_usuario_id
            and enviado_en > clock_timestamp() - interval '24 hours') >= 3 then 'DEMASIADOS_ENVIOS'
  end;
$$;

create function public.mi_verificacion() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid := (select auth.uid());
  v moderacion.verificaciones%rowtype;
  v_traba text;
begin
  if v_usuario is null then return moderacion.error_live('SIN_SESION', 'Necesitás iniciar sesión.'); end if;
  select * into v from moderacion.verificaciones where usuario_id = v_usuario order by enviado_en desc limit 1;
  v_traba := moderacion.traba_verificacion(v_usuario);
  return jsonb_build_object('ok', true,
    'estado', coalesce(v.estado, 'sin_pedir'),
    'motivo', case when v.estado in ('rechazada', 'quitada') then v.motivo end,
    'enviado_en', v.enviado_en, 'decidido_en', v.decidido_en,
    'puede_enviar', v_traba is null and coalesce(v.estado, '') not in ('en_revision', 'verificada'),
    'por_que_no', v_traba);
end;
$$;

create function public.enviar_verificacion(p_anverso text, p_reverso text, p_selfie text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_fotos text[] := array[p_anverso, p_reverso, p_selfie];
  v_forma text;
  v_persona public.usuarios%rowtype;
  v moderacion.verificaciones%rowtype;
  v_traba text;
begin
  if v_error is not null then return v_error; end if;
  select * into v_persona from public.usuarios where id = v_usuario for no key update;

  select * into v from moderacion.verificaciones where usuario_id = v_usuario and estado = 'en_revision';
  if found and v_fotos = array(
       select path from moderacion.verificacion_fotos where verificacion_id = v.id
        order by array_position(array['anverso', 'reverso', 'selfie'], tipo)) then
    return jsonb_build_object('ok', true, 'estado', v.estado, 'enviado_en', v.enviado_en);
  end if;

  v_traba := moderacion.traba_verificacion(v_usuario);
  if v_traba = 'SIN_CELULAR' then
    return moderacion.error_live(v_traba, 'Verificá tu celular para continuar.');
  end if;
  if v_traba = 'FALTAN_DATOS' then
    return moderacion.error_live(v_traba, 'Completá tu nombre y apellido para continuar.');
  end if;
  if v.id is not null then
    return moderacion.error_live('YA_EN_REVISION', 'Ya estamos revisando tus fotos.');
  end if;
  if exists (select 1 from moderacion.verificaciones where usuario_id = v_usuario and estado = 'verificada') then
    return moderacion.error_live('YA_VERIFICADA', 'Tu cuenta ya está verificada.');
  end if;
  if v_traba = 'DEMASIADOS_ENVIOS' then
    return moderacion.error_live(v_traba, 'Llegaste al límite de envíos. Probá de nuevo mañana.');
  end if;

  v_forma := '^' || v_usuario::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$';
  if (select count(distinct f) from unnest(v_fotos) f) <> 3
     or exists (
       select 1 from unnest(v_fotos) f
        where f is null or f !~ v_forma
           or exists (select 1 from moderacion.verificacion_fotos u where u.path = f)
           -- Menos de 12 h: la limpieza de las sin usar (24 h) no puede borrarla mientras se usa.
           or not exists (select 1 from storage.objects o where o.bucket_id = 'verificaciones' and o.name = f
                            and o.created_at > clock_timestamp() - interval '12 hours')
     ) then
    return moderacion.error_live('FOTO_INVALIDA', 'Revisá las fotos y volvé a subirlas.');
  end if;

  insert into moderacion.verificaciones (usuario_id, nombre, apellido, nombre_completo)
  values (v_usuario, v_persona.nombre, v_persona.apellido, v_persona.nombre_completo)
  returning * into v;
  insert into moderacion.verificacion_fotos (path, verificacion_id, tipo)
  select f.path, v.id, (array['anverso', 'reverso', 'selfie'])[f.n]
    from unnest(v_fotos) with ordinality as f(path, n);
  return jsonb_build_object('ok', true, 'estado', v.estado, 'enviado_en', v.enviado_en);
end;
$$;

create function public.cancelar_verificacion() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_estado text;
begin
  if v_error is not null then return v_error; end if;
  perform 1 from public.usuarios where id = v_usuario for no key update;
  select estado into v_estado from moderacion.verificaciones
   where usuario_id = v_usuario order by enviado_en desc limit 1;
  if v_estado = 'cancelada' then return jsonb_build_object('ok', true, 'estado', v_estado); end if;
  if v_estado is distinct from 'en_revision' then
    return moderacion.error_live('NO_PENDIENTE', 'No tenés un pedido en revisión.');
  end if;
  perform moderacion.cancelar_pedido_verificacion(v_usuario);
  return jsonb_build_object('ok', true, 'estado', 'cancelada');
end;
$$;

create function public.verificaciones_admin(p_estado text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  if p_estado is null or p_estado not in ('en_revision', 'verificada') then
    return moderacion.error_live('ESTADO_INVALIDO', 'Estado no válido.');
  end if;
  return jsonb_build_object('ok', true, 'verificaciones', coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', t.id, 'usuario_id', t.usuario_id, 'nombre', t.nombre, 'apellido', t.apellido,
        'usuario', t.nombre_usuario, 'enviado_en', t.enviado_en, 'decidido_en', t.decidido_en,
        'es_propia', t.usuario_id = (select auth.uid()))
      order by t.orden)
      from (
        -- Pendientes: la más vieja primero. Verificadas: la más reciente primero.
        select v.id, v.usuario_id, v.nombre, v.apellido, u.nombre_usuario, v.enviado_en, v.decidido_en,
               row_number() over (order by
                 case when v.estado = 'en_revision' then v.enviado_en end asc,
                 v.decidido_en desc, v.id) as orden
          from moderacion.verificaciones v join public.usuarios u on u.id = v.usuario_id
         where v.estado = p_estado
         order by orden
         limit 200
      ) t), '[]'::jsonb));
end;
$$;

-- Toma los candados de una decisión sobre la cuenta y devuelve el rechazo, si lo hay.
create function moderacion.tomar_verificacion_admin(p_usuario_id uuid) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés revisar verificaciones.');
  end if;
  perform 1 from public.usuarios where id = p_usuario_id for no key update;
  if not found then return moderacion.error_live('NO_ENCONTRADA', 'Verificación no encontrada.'); end if;
  if p_usuario_id = (select auth.uid()) then
    return moderacion.error_live('ES_PROPIA', 'No podés revisar tu propia verificación.');
  end if;
  return null;
end;
$$;

-- Deja constancia y abre esa foto, para ese administrador, por 5 minutos.
create function public.abrir_foto_verificacion(p_id uuid, p_foto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid := (select usuario_id from moderacion.verificaciones where id = p_id);
  v_error jsonb := moderacion.tomar_verificacion_admin(v_usuario);
  v_path text;
  v_ahora timestamptz;
begin
  if v_error is not null then return v_error; end if;
  select path into v_path from moderacion.verificacion_fotos
   where verificacion_id = p_id and tipo = p_foto and descartada_en is null;
  if not found then
    return moderacion.error_live('FOTO_NO_DISPONIBLE', 'Esa foto ya no se puede ver.');
  end if;
  v_ahora := clock_timestamp();
  insert into moderacion.verificacion_aperturas (path, admin_id, abierta_en, vence_en)
  values (v_path, (select auth.uid()), v_ahora, v_ahora + interval '5 minutes');
  return jsonb_build_object('ok', true, 'path', v_path, 'vence_en', v_ahora + interval '5 minutes');
end;
$$;

-- La usa la política de Storage.
create function public.puede_ver_foto_verificacion(p_path text) returns boolean
language sql security definer set search_path = '' as $$
  select public.es_admin_remata() and exists (
    select 1 from moderacion.verificacion_aperturas a
      join moderacion.verificacion_fotos f on f.path = a.path
      join moderacion.verificaciones v on v.id = f.verificacion_id
     where a.path = p_path and a.admin_id = (select auth.uid()) and a.vence_en > clock_timestamp()
       and f.descartada_en is null and v.usuario_id <> (select auth.uid()));
$$;
create policy verificaciones_leer on storage.objects for select to authenticated
  using (bucket_id = 'verificaciones' and public.puede_ver_foto_verificacion(name));

create function public.aprobar_verificacion(p_id uuid, p_legible boolean, p_nombre_coincide boolean,
  p_selfie_coincide boolean, p_carnet text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid := (select usuario_id from moderacion.verificaciones where id = p_id);
  v_error jsonb := moderacion.tomar_verificacion_admin(v_usuario);
  v moderacion.verificaciones%rowtype;
  v_persona public.usuarios%rowtype;
  v_carnet text;
  v_huella text;
begin
  if v_error is not null then return v_error; end if;
  if exists (select 1 from moderacion.cuentas where usuario_id = v_usuario) then
    return moderacion.error_live('CUENTA_RESTRINGIDA', 'La cuenta está suspendida.');
  end if;
  select * into v from moderacion.verificaciones where id = p_id for update;
  if v.estado <> 'en_revision' then
    return moderacion.error_live('YA_DECIDIDA', 'Ese pedido ya no está en revisión.');
  end if;
  select * into v_persona from public.usuarios where id = v_usuario;
  if moderacion.nombre_parejo(v_persona.nombre) <> moderacion.nombre_parejo(v.nombre)
     or moderacion.nombre_parejo(v_persona.apellido) <> moderacion.nombre_parejo(v.apellido)
     or moderacion.nombre_parejo(v_persona.nombre_completo) <> moderacion.nombre_parejo(v.nombre_completo) then
    perform moderacion.cancelar_pedido_verificacion(v_usuario);
    return moderacion.error_live('YA_DECIDIDA', 'El nombre cambió y el pedido se canceló.');
  end if;
  if exists (
    select 1 from moderacion.verificacion_fotos f
     where f.verificacion_id = v.id
       and not exists (select 1 from moderacion.verificacion_aperturas a
                        where a.path = f.path and a.admin_id = (select auth.uid()))
  ) then
    return moderacion.error_live('FALTA_ABRIR', 'Abrí las tres fotos antes de aprobar.');
  end if;
  if p_legible is not true or p_nombre_coincide is not true or p_selfie_coincide is not true then
    return moderacion.error_live('FALTA_CONFIRMAR', 'Para aprobar, comprobá los tres puntos.');
  end if;
  -- Sin puntos, espacios, guiones, ceros adelante ni departamento: el mismo carnet da la misma huella.
  v_carnet := regexp_replace(regexp_replace(upper(coalesce(p_carnet, '')), '[^A-Z0-9]', '', 'g'),
    '^0+|(LP|SC|CB|OR|PT|CH|TJ|BE|PD)$', '', 'g');
  -- La E de adelante es la del carnet de extranjero: forma parte del número.
  if v_carnet !~ '^E?[0-9]{4,11}[A-Z]?$' then
    return moderacion.error_live('CARNET_INVALIDO', 'Escribí el número de carnet.');
  end if;
  select encode(extensions.hmac(convert_to(v_carnet, 'UTF8'), clave, 'sha256'), 'hex') into v_huella
    from moderacion.verificacion_clave;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.verificacion.carnet:' || v_huella, 0));
  if exists (select 1 from moderacion.verificaciones where huella = v_huella and estado = 'verificada') then
    return moderacion.error_live('CARNET_EN_USO', 'Ese carnet ya está en otra cuenta verificada.');
  end if;

  update moderacion.verificaciones
     set estado = 'verificada', huella = v_huella, decidido_en = clock_timestamp(), decidido_por = (select auth.uid())
   where id = v.id;
  perform moderacion.descartar_fotos_verificacion(v.id);
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), v.id, 'verificacion', 'verificacion_aprobada', 'Controles confirmados.');
  return jsonb_build_object('ok', true, 'estado', 'verificada');
end;
$$;

create function public.rechazar_verificacion(p_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid := (select usuario_id from moderacion.verificaciones where id = p_id);
  v_error jsonb := moderacion.tomar_verificacion_admin(v_usuario);
  v_motivo text := moderacion.limpiar_texto(p_motivo);
begin
  if v_error is not null then return v_error; end if;
  perform 1 from moderacion.verificaciones where id = p_id and estado = 'en_revision' for update;
  if not found then
    return moderacion.error_live('YA_DECIDIDA', 'Ese pedido ya no está en revisión.');
  end if;
  if char_length(v_motivo) not between 1 and 500 then
    return moderacion.error_live('MOTIVO_INVALIDO', 'Escribí un motivo de hasta 500 caracteres.');
  end if;
  update moderacion.verificaciones
     set estado = 'rechazada', motivo = v_motivo, decidido_en = clock_timestamp(), decidido_por = (select auth.uid())
   where id = p_id;
  perform moderacion.descartar_fotos_verificacion(p_id);
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), p_id, 'verificacion', 'verificacion_rechazada', 'Pedido rechazado.');
  return jsonb_build_object('ok', true, 'estado', 'rechazada');
end;
$$;

create function public.quitar_verificacion(p_usuario_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_verificacion_admin(p_usuario_id);
  v_motivo text := moderacion.limpiar_texto(p_motivo);
  v_id uuid;
begin
  if v_error is not null then return v_error; end if;
  select id into v_id from moderacion.verificaciones
   where usuario_id = p_usuario_id and estado = 'verificada' for update;
  if not found then
    return moderacion.error_live('NO_ENCONTRADA', 'Esa cuenta no está verificada.');
  end if;
  if char_length(v_motivo) not between 1 and 500 then
    return moderacion.error_live('MOTIVO_INVALIDO', 'Escribí un motivo de hasta 500 caracteres.');
  end if;
  update moderacion.verificaciones
     set estado = 'quitada', huella = null, motivo = v_motivo, decidido_en = clock_timestamp(),
         decidido_por = (select auth.uid())
   where id = v_id;
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), v_id, 'verificacion', 'verificacion_quitada', 'Verificación quitada.');
  return jsonb_build_object('ok', true, 'estado', 'quitada');
end;
$$;

-- Lo único que se sabe desde afuera. Solo mira los primeros 100 ids.
create function public.cuentas_verificadas(p_ids uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select v.usuario_id from moderacion.verificaciones v
   where v.estado = 'verificada'
     and v.usuario_id in (select t.id from unnest(p_ids) as t(id) limit 100)
     and not exists (select 1 from moderacion.cuentas c where c.usuario_id = v.usuario_id);
$$;

-- Para la tarea que borra por la API de Storage: las descartadas (también las ya borradas sin
-- confirmar) y las subidas sin usar.
create function public.verificaciones_para_borrar(p_limite integer default 100) returns setof text
language sql stable security definer set search_path = '' as $$
  select t.path from (
    select o.name as path, o.created_at as desde from storage.objects o
      left join moderacion.verificacion_fotos f on f.path = o.name
     where o.bucket_id = 'verificaciones'
       and (f.descartada_en is not null or (f.path is null and o.created_at < now() - interval '24 hours'))
    union all
    select f.path, f.descartada_en from moderacion.verificacion_fotos f
     where f.descartada_en is not null and f.borrada_en is null
       and not exists (select 1 from storage.objects o where o.bucket_id = 'verificaciones' and o.name = f.path)
  ) t
  order by t.desde
  limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;

create function public.confirmar_verificaciones_borradas(p_paths text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_borradas integer;
begin
  update moderacion.verificacion_fotos f set borrada_en = clock_timestamp()
   where f.path = any (p_paths) and f.descartada_en is not null and f.borrada_en is null
     and not exists (select 1 from storage.objects o where o.bucket_id = 'verificaciones' and o.name = f.path);
  get diagnostics v_borradas = row_count;
  return jsonb_build_object('ok', true, 'borradas', v_borradas);
end;
$$;

-- Igual que antes, más las fotos de verificación.
create or replace function moderacion.avisar_limpieza_pagos() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secreto text;
begin
  if not exists (select 1 from public.fotos_qr_para_borrar(1))
    and not exists (select 1 from public.evidencia_huerfana(1))
    and not exists (select 1 from public.verificaciones_para_borrar(1)) then return; end if;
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

revoke all on function moderacion.validar_imagen_verificacion(), moderacion.nombre_parejo(text),
  moderacion.descartar_fotos_verificacion(uuid), moderacion.cancelar_pedido_verificacion(uuid),
  moderacion.verificacion_por_nombre(), moderacion.verificacion_por_suspension(),
  moderacion.traba_verificacion(uuid), moderacion.tomar_verificacion_admin(uuid),
  moderacion.avisar_limpieza_pagos()
  from public, anon, authenticated, service_role;
revoke all on function public.mi_verificacion(), public.enviar_verificacion(text, text, text),
  public.cancelar_verificacion(), public.verificaciones_admin(text), public.abrir_foto_verificacion(uuid, text),
  public.puede_ver_foto_verificacion(text),
  public.aprobar_verificacion(uuid, boolean, boolean, boolean, text), public.rechazar_verificacion(uuid, text),
  public.quitar_verificacion(uuid, text), public.cuentas_verificadas(uuid[]),
  public.verificaciones_para_borrar(integer), public.confirmar_verificaciones_borradas(text[])
  from public, anon, authenticated, service_role;
grant execute on function public.mi_verificacion(), public.enviar_verificacion(text, text, text),
  public.cancelar_verificacion(), public.verificaciones_admin(text), public.abrir_foto_verificacion(uuid, text),
  public.puede_ver_foto_verificacion(text),
  public.aprobar_verificacion(uuid, boolean, boolean, boolean, text), public.rechazar_verificacion(uuid, text),
  public.quitar_verificacion(uuid, text)
  to authenticated;
grant execute on function public.cuentas_verificadas(uuid[]) to anon, authenticated;
grant execute on function public.verificaciones_para_borrar(integer),
  public.confirmar_verificaciones_borradas(text[]) to service_role;
