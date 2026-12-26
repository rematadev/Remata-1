-- QR con el que cobra el vendedor: carga, comprobación del nombre, revisión con carnets si es de otra
-- persona, cambio, baja y pago simulado de lo liberado.
-- Orden de candados: moderación, orden, cobro, (reclamo, entrega), pago, QR.
-- Las funciones que cambian un QR toman antes el candado 'remata.qr' (unicidad entre vendedores) y
-- solo toman órdenes y cobros con SKIP LOCKED: nunca esperan por ellos con un QR tomado.
--
-- La base no puede saber si la imagen corresponde al contenido que mandó la web. El panel tiene que
-- volver a leer la imagen y compararla con `contenido` antes de aprobar.

create type public.estado_qr as enum
  ('faltan_fotos', 'en_revision', 'aprobado', 'rechazado', 'cancelado', 'dado_de_baja');

create table public.qr_vendedor (
  id uuid primary key default extensions.gen_random_uuid(),
  vendedor_id uuid not null references public.usuarios (id) on delete restrict,
  imagen_path text not null unique,
  contenido text not null check (char_length(contenido) between 1 and 2000),
  vence_en date not null,
  de_otra_persona boolean not null,
  titular_nombre text,
  estado public.estado_qr not null,
  -- Motivo del último rechazo o de la baja.
  motivo text,
  rechazos integer not null default 0,
  enviado_en timestamptz,
  -- Vencido no decide nada: el panel lo muestra atrasado.
  revision_vence_en timestamptz,
  decidido_en timestamptz,
  aprobado_en timestamptz,
  rige_desde timestamptz,
  fotos_borradas_en timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now()
);
create index qr_vendedor_vendedor_idx on public.qr_vendedor (vendedor_id);
create index qr_vendedor_contenido_idx on public.qr_vendedor using hash (contenido);
create trigger set_qr_vendedor_updated_at before update on public.qr_vendedor
for each row execute function public.set_updated_at();

alter table public.cobros add column qr_id uuid references public.qr_vendedor (id) on delete restrict;

create table moderacion.qr_fotos (
  path text primary key,
  qr_id uuid not null references public.qr_vendedor (id) on delete restrict,
  persona text not null check (persona in ('vendedor', 'titular')),
  tipo text not null check (tipo in ('frente', 'dorso', 'con_carnet')),
  usada_en timestamptz not null default clock_timestamp(),
  -- Desde que se descarta nadie la lee y queda para borrar.
  descartada_en timestamptz,
  borrada_en timestamptz
);
create index qr_fotos_qr_idx on moderacion.qr_fotos (qr_id);

create table moderacion.qr_aperturas (
  id bigint generated always as identity primary key,
  path text not null references moderacion.qr_fotos (path),
  admin_id uuid not null,
  abierta_en timestamptz not null,
  vence_en timestamptz not null
);
create index qr_aperturas_path_idx on moderacion.qr_aperturas (path, admin_id);

create table moderacion.qr_clave (
  id boolean primary key default true check (id),
  clave bytea not null default extensions.gen_random_bytes(32)
);
insert into moderacion.qr_clave default values;

-- HMAC del número de carnet del titular: el número no se guarda.
create table moderacion.qr_titulares (
  qr_id uuid primary key references public.qr_vendedor (id) on delete restrict,
  huella text not null
);
create index qr_titulares_huella_idx on moderacion.qr_titulares (huella);

alter table moderacion.qr_fotos enable row level security;
alter table moderacion.qr_aperturas enable row level security;
alter table moderacion.qr_clave enable row level security;
alter table moderacion.qr_titulares enable row level security;
revoke all on moderacion.qr_fotos, moderacion.qr_aperturas, moderacion.qr_clave, moderacion.qr_titulares
  from public, anon, authenticated, service_role;
revoke all on sequence moderacion.qr_aperturas_id_seq from public, anon, authenticated, service_role;

alter table moderacion.eventos drop constraint eventos_objetivo_tipo_check;
alter table moderacion.eventos add constraint eventos_objetivo_tipo_check
  check (objetivo_tipo in ('cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr'));

alter table public.qr_vendedor enable row level security;
revoke all on public.qr_vendedor from public, anon, authenticated;
-- Sin contenido: con él se puede armar el QR.
grant select (id, vendedor_id, imagen_path, vence_en, de_otra_persona, titular_nombre, estado, motivo, rechazos,
  enviado_en, revision_vence_en, decidido_en, aprobado_en, rige_desde, fotos_borradas_en, created_at, updated_at)
  on public.qr_vendedor to authenticated;
grant select, insert, update, delete on public.qr_vendedor to service_role;
create policy qr_vendedor_select on public.qr_vendedor for select to authenticated
  using ((select auth.uid()) = vendedor_id or (select public.es_admin_remata()));
create policy cuenta_remata_habilitada on public.qr_vendedor as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('qr-cobro', 'qr-cobro', false, 2097152, array['image/jpeg']),
       ('revision-qr', 'revision-qr', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Sin políticas de UPDATE ni DELETE: nadie pisa, mueve ni borra una imagen.
create policy qr_cobro_subir on storage.objects for insert to authenticated with check (
  bucket_id = 'qr-cobro' and (select public.mi_cuenta_remata_habilitada())
  and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'));
create policy qr_cobro_leer on storage.objects for select to authenticated using (
  bucket_id = 'qr-cobro' and (select public.mi_cuenta_remata_habilitada())
  and (split_part(name, '/', 1) = (select auth.uid())::text or (select public.es_admin_remata())));
create policy revision_qr_subir on storage.objects for insert to authenticated with check (
  bucket_id = 'revision-qr' and (select public.mi_cuenta_remata_habilitada())
  and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'));

create function moderacion.validar_imagen_qr() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := split_part(new.name, '/', 1);
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if exists (select 1 from moderacion.cuentas where usuario_id::text = v_usuario)
     or not exists (select 1 from auth.users a join public.usuarios u on u.id = a.id
                     where a.id::text = v_usuario and a.phone_confirmed_at is not null)
     or exists (select 1 from moderacion.qr_fotos where path = new.name and new.bucket_id = 'revision-qr') then
    raise exception 'No podés subir esta foto.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('remata.fotos.qr:' || new.bucket_id || ':' || v_usuario, 0));
  if (select count(*) from storage.objects
       where bucket_id = new.bucket_id and name like v_usuario || '/%' and name <> new.name
         and created_at > clock_timestamp() - interval '24 hours') >= 40 then
    raise exception 'Llegaste al límite de fotos por hoy.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger validar_imagen_qr before insert on storage.objects
for each row when (new.bucket_id in ('qr-cobro', 'revision-qr'))
execute function moderacion.validar_imagen_qr();

create function moderacion.hoy() returns date
language sql stable set search_path = ''
as $$ select (clock_timestamp() at time zone 'America/La_Paz')::date; $$;

-- El último aprobado que ya rige, aunque esté vencido: uno anterior nunca vuelve a usarse por eso.
create function moderacion.qr_vigente(p_vendedor_id uuid) returns uuid
language sql stable set search_path = ''
as $$
  select id from public.qr_vendedor
   where vendedor_id = p_vendedor_id and estado = 'aprobado' and rige_desde <= clock_timestamp()
   order by rige_desde desc, aprobado_en desc limit 1;
$$;

-- El día del vencimiento ya no recibe: no se sabe a qué hora lo corta la app del vendedor.
-- Quien llama tiene la orden y el cobro tomados.
create function moderacion.pagar_cobro(p_orden_id uuid) returns boolean
language plpgsql set search_path = '' as $$
declare
  v_vendedor_id uuid;
  v_qr public.qr_vendedor%rowtype;
begin
  if moderacion.proveedor_pagos() is distinct from 'simulado' then return false; end if;
  select vendedor_id into v_vendedor_id from public.cobros where orden_id = p_orden_id and estado = 'por_pagar';
  if not found or exists (select 1 from moderacion.cuentas where usuario_id = v_vendedor_id) then return false; end if;
  -- FOR SHARE: una baja a la vez espera o hace que se relea.
  select * into v_qr from public.qr_vendedor where id = moderacion.qr_vigente(v_vendedor_id) for share;
  if not found or v_qr.estado <> 'aprobado' or v_qr.vence_en <= moderacion.hoy() then return false; end if;
  update public.cobros set estado = 'pagado', pagado_en = clock_timestamp(), qr_id = v_qr.id
   where orden_id = p_orden_id and estado = 'por_pagar';
  return found;
end;
$$;

create function moderacion.pagar_cobros(p_vendedor_id uuid default null) returns integer
language plpgsql set search_path = '' as $$
declare
  v_candidato record;
  v_pagados integer := 0;
begin
  if moderacion.proveedor_pagos() is distinct from 'simulado' then return 0; end if;
  for v_candidato in
    select c.orden_id from public.cobros c
     where c.estado = 'por_pagar' and (p_vendedor_id is null or c.vendedor_id = p_vendedor_id)
       and not exists (select 1 from moderacion.cuentas m where m.usuario_id = c.vendedor_id)
       and exists (select 1 from public.qr_vendedor q
                    where q.id = moderacion.qr_vigente(c.vendedor_id) and q.vence_en > moderacion.hoy())
     order by c.liberado_en
  loop
    begin
      perform 1 from public.ordenes where id = v_candidato.orden_id for update skip locked;
      if not found then continue; end if;
      perform 1 from public.cobros where orden_id = v_candidato.orden_id for update skip locked;
      if not found then continue; end if;
      if moderacion.pagar_cobro(v_candidato.orden_id) then v_pagados := v_pagados + 1; end if;
    exception when others then
      raise warning 'pagar_cobros: orden % no se pudo pagar: % (SQLSTATE %)',
        v_candidato.orden_id, sqlerrm, sqlstate;
    end;
  end loop;
  return v_pagados;
end;
$$;

create function public.pagar_cobros_pendientes() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  return moderacion.pagar_cobros();
end;
$$;

-- Igual que antes, más el envío al QR del vendedor.
create or replace function moderacion.liberar_cobro(p_orden_id uuid) returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.cobros set estado = 'por_pagar', liberado_en = clock_timestamp()
   where orden_id = p_orden_id and estado in ('retenido', 'frenado');
  if not found then return false; end if;
  update public.ordenes set estado = 'completada' where id = p_orden_id;
  perform moderacion.pagar_cobro(p_orden_id);
  return true;
end;
$$;

-- Contenido que ya es de otra cuenta, que usó una suspendida o que se dio de baja.
create function moderacion.qr_en_uso(p_contenido text, p_vendedor_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.qr_vendedor q
     where q.contenido = p_contenido
       and (q.estado = 'dado_de_baja'
         or (q.vendedor_id <> p_vendedor_id
             and (q.estado = 'en_revision' or q.aprobado_en is not null
                  or exists (select 1 from moderacion.cuentas m where m.usuario_id = q.vendedor_id)))));
$$;

-- Quien administra es parte si es quien vende, figura como titular o cargó ese mismo QR.
create function moderacion.qr_es_parte(p_qr public.qr_vendedor) returns boolean
language sql stable set search_path = ''
as $$
  select p_qr.vendedor_id = (select auth.uid())
    or exists (select 1 from public.usuarios u
                where u.id = (select auth.uid())
                  and lower(regexp_replace(btrim(u.nombre_completo), '\s+', ' ', 'g'))
                    = lower(regexp_replace(p_qr.titular_nombre, '\s+', ' ', 'g')))
    or exists (select 1 from public.qr_vendedor q
                where q.vendedor_id = (select auth.uid()) and q.contenido = p_qr.contenido);
$$;

create function moderacion.descartar_fotos(p_qr_id uuid) returns void
language sql set search_path = ''
as $$
  update moderacion.qr_fotos set descartada_en = clock_timestamp() where qr_id = p_qr_id and descartada_en is null;
$$;

-- Toma los candados de una decisión y devuelve el rechazo, si lo hay.
create function moderacion.tomar_qr_admin(p_qr_id uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_qr public.qr_vendedor%rowtype;
begin
  if v_error is not null then return v_error; end if;
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés revisar este QR.');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.qr', 0));
  select * into v_qr from public.qr_vendedor where id = p_qr_id for update;
  if not found then return moderacion.error_live('QR_NO_ENCONTRADO', 'QR no encontrado.'); end if;
  if moderacion.qr_es_parte(v_qr) then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés revisar este QR.');
  end if;
  return null;
end;
$$;

create function public.cargar_qr_cobro(p_imagen_path text, p_contenido text, p_vence_en date,
  p_de_otra_persona boolean, p_sin_monto boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_usuario uuid := (select auth.uid());
  v_contenido text := moderacion.limpiar_texto(p_contenido);
  v_qr public.qr_vendedor%rowtype;
  v_ahora timestamptz;
begin
  if v_error is not null then return v_error; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.qr', 0));
  select * into v_qr from public.qr_vendedor where imagen_path = p_imagen_path and vendedor_id = v_usuario;
  if found then return jsonb_build_object('ok', true, 'qr_id', v_qr.id, 'estado', v_qr.estado); end if;

  if p_sin_monto is not true then
    return moderacion.error_live('FALTA_CONFIRMAR', 'Confirmá que lo creaste sin monto.');
  end if;
  if p_de_otra_persona is null then
    return moderacion.error_live('FALTA_TITULARIDAD', 'Elegí a nombre de quién está.');
  end if;
  if p_vence_en is null or p_vence_en < (moderacion.hoy() + interval '1 month')::date
     or p_vence_en > (moderacion.hoy() + interval '2 years 1 month')::date then
    return moderacion.error_live('VENCIMIENTO_INVALIDO', 'Tiene que vencer entre 1 mes y 2 años desde hoy.');
  end if;
  if char_length(v_contenido) not between 1 and 2000 then
    return moderacion.error_live('QR_ILEGIBLE', 'No pudimos leer el QR.');
  end if;
  if p_imagen_path is null or p_imagen_path !~ ('^' || v_usuario::text
       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')
     or not exists (select 1 from storage.objects where bucket_id = 'qr-cobro' and name = p_imagen_path) then
    return moderacion.error_live('IMAGEN_INVALIDA', 'Volvé a subir la imagen de tu QR.');
  end if;
  if moderacion.qr_en_uso(v_contenido, v_usuario) then
    return moderacion.error_live('QR_NO_DISPONIBLE', 'Ese QR no se puede usar.');
  end if;

  -- Reemplaza lo que estaba pendiente o esperando regir.
  v_ahora := clock_timestamp();
  perform moderacion.descartar_fotos(id) from public.qr_vendedor
    where vendedor_id = v_usuario and estado in ('faltan_fotos', 'en_revision');
  update public.qr_vendedor set estado = 'cancelado'
   where vendedor_id = v_usuario
     and (estado in ('faltan_fotos', 'en_revision') or (estado = 'aprobado' and rige_desde > v_ahora));

  insert into public.qr_vendedor (vendedor_id, imagen_path, contenido, vence_en, de_otra_persona, estado,
    enviado_en, revision_vence_en)
  values (v_usuario, p_imagen_path, v_contenido, p_vence_en, p_de_otra_persona,
    (case when p_de_otra_persona then 'faltan_fotos' else 'en_revision' end)::public.estado_qr,
    case when not p_de_otra_persona then v_ahora end,
    case when not p_de_otra_persona then v_ahora + interval '24 hours' end)
  returning * into v_qr;
  return jsonb_build_object('ok', true, 'qr_id', v_qr.id, 'estado', v_qr.estado);
end;
$$;

-- Fotos en orden: vendedor (frente, dorso, con carnet y papel) y después titular (igual).
create function public.enviar_fotos_qr(p_qr_id uuid, p_titular_nombre text, p_fotos text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_usuario uuid := (select auth.uid());
  v_titular text := regexp_replace(moderacion.limpiar_texto(p_titular_nombre), '\s+', ' ', 'g');
  v_forma text;
  v_qr public.qr_vendedor%rowtype;
  v_ahora timestamptz;
begin
  if v_error is not null then return v_error; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.qr', 0));
  select * into v_qr from public.qr_vendedor where id = p_qr_id and vendedor_id = v_usuario for update;
  if not found then return moderacion.error_live('QR_NO_ENCONTRADO', 'QR no encontrado.'); end if;
  if v_qr.estado = 'en_revision' and p_fotos = array(
       select path from moderacion.qr_fotos where qr_id = v_qr.id and descartada_en is null
        order by persona desc, case tipo when 'frente' then 1 when 'dorso' then 2 else 3 end) then
    return jsonb_build_object('ok', true, 'estado', v_qr.estado, 'revision_vence_en', v_qr.revision_vence_en);
  end if;
  if not v_qr.de_otra_persona or v_qr.estado not in ('faltan_fotos', 'rechazado')
     or exists (select 1 from public.qr_vendedor where vendedor_id = v_usuario and created_at > v_qr.created_at
                   and estado <> 'cancelado') then
    return moderacion.error_live('QR_NO_PENDIENTE', 'Ese QR no está esperando fotos.');
  end if;
  if v_qr.vence_en <= moderacion.hoy() then
    return moderacion.error_live('QR_VENCIDO', 'Ese QR está vencido. Cargá otro.');
  end if;
  if char_length(v_titular) not between 3 and 120 or position(' ' in v_titular) = 0 then
    return moderacion.error_live('TITULAR_INVALIDO', 'Escribí nombre y apellido del titular.');
  end if;
  v_forma := '^' || v_usuario::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$';
  if cardinality(p_fotos) is distinct from 6
     or (select count(distinct f) from unnest(p_fotos) f) <> 6
     or exists (
       select 1 from unnest(p_fotos) f
        where f is null or f !~ v_forma
           or exists (select 1 from moderacion.qr_fotos u where u.path = f)
           -- Menos de 12 h: la limpieza de las sin usar (24 h) no puede borrarla mientras se usa.
           or not exists (select 1 from storage.objects o where o.bucket_id = 'revision-qr' and o.name = f
                            and o.created_at > clock_timestamp() - interval '12 hours')
     ) then
    return moderacion.error_live('FOTO_INVALIDA', 'Revisá las fotos y volvé a subirlas.');
  end if;
  if moderacion.qr_en_uso(v_qr.contenido, v_usuario) then
    return moderacion.error_live('QR_NO_DISPONIBLE', 'Ese QR no se puede usar.');
  end if;

  v_ahora := clock_timestamp();
  insert into moderacion.qr_fotos (path, qr_id, persona, tipo)
  select f.path, v_qr.id, case when f.n <= 3 then 'vendedor' else 'titular' end,
         (array['frente', 'dorso', 'con_carnet'])[((f.n - 1) % 3) + 1]
    from unnest(p_fotos) with ordinality as f(path, n);
  update public.qr_vendedor
     set estado = 'en_revision', titular_nombre = v_titular, motivo = null, fotos_borradas_en = null,
         enviado_en = v_ahora, revision_vence_en = v_ahora + interval '24 hours'
   where id = v_qr.id
  returning * into v_qr;
  return jsonb_build_object('ok', true, 'estado', v_qr.estado, 'revision_vence_en', v_qr.revision_vence_en);
end;
$$;

create function public.cancelar_qr_cobro(p_qr_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_qr public.qr_vendedor%rowtype;
begin
  if v_error is not null then return v_error; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.qr', 0));
  select * into v_qr from public.qr_vendedor where id = p_qr_id and vendedor_id = (select auth.uid()) for update;
  if not found then return moderacion.error_live('QR_NO_ENCONTRADO', 'QR no encontrado.'); end if;
  if v_qr.estado = 'cancelado' then return jsonb_build_object('ok', true, 'estado', v_qr.estado); end if;
  if not (v_qr.estado in ('faltan_fotos', 'en_revision')
          or (v_qr.estado = 'aprobado' and v_qr.rige_desde > clock_timestamp())) then
    return moderacion.error_live('QR_EN_USO', 'Ese QR ya no se puede cancelar.');
  end if;
  perform moderacion.descartar_fotos(v_qr.id);
  update public.qr_vendedor set estado = 'cancelado' where id = v_qr.id;
  return jsonb_build_object('ok', true, 'estado', 'cancelado');
end;
$$;

-- En un QR propio solo cuenta p_nombre_coincide: el nombre que muestra una app al escanearlo.
create function public.aprobar_qr_cobro(p_qr_id uuid, p_nombre_coincide boolean default false,
  p_caras_coinciden boolean default false, p_carnets_vigentes boolean default false,
  p_papel_correcto boolean default false, p_carnet_titular text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_qr_admin(p_qr_id);
  v_qr public.qr_vendedor%rowtype;
  v_carnet text;
  v_huella text;
  v_ahora timestamptz;
  v_rige timestamptz;
begin
  if v_error is not null then return v_error; end if;
  select * into v_qr from public.qr_vendedor where id = p_qr_id;
  if v_qr.estado = 'aprobado' then return jsonb_build_object('ok', true, 'estado', v_qr.estado, 'rige_desde', v_qr.rige_desde); end if;
  if v_qr.estado <> 'en_revision' then
    return moderacion.error_live('QR_NO_PENDIENTE', 'Ese QR no está para revisar.');
  end if;
  if exists (select 1 from moderacion.cuentas where usuario_id = v_qr.vendedor_id) then
    return moderacion.error_live('CUENTA_SUSPENDIDA', 'La cuenta está suspendida.');
  end if;
  if v_qr.vence_en <= moderacion.hoy() then
    return moderacion.error_live('QR_VENCIDO', 'El QR está vencido. Rechazalo.');
  end if;
  if p_nombre_coincide is not true or (v_qr.de_otra_persona and (p_caras_coinciden is not true
       or p_carnets_vigentes is not true or p_papel_correcto is not true)) then
    return moderacion.error_live('FALTAN_CONTROLES', 'Para aprobar, comprobá todos los puntos.');
  end if;
  -- Las seis que están ahora: si el vendedor las reenvió, hay que abrirlas de nuevo.
  if v_qr.de_otra_persona and exists (
    select 1 from moderacion.qr_fotos f
     where f.qr_id = v_qr.id and f.descartada_en is null
       and not exists (select 1 from moderacion.qr_aperturas a where a.path = f.path and a.admin_id = (select auth.uid()))
  ) then
    return moderacion.error_live('FALTA_VER_FOTOS', 'Abrí las seis fotos antes de aprobar.');
  end if;
  if moderacion.qr_en_uso(v_qr.contenido, v_qr.vendedor_id) then
    return moderacion.error_live('QR_NO_DISPONIBLE', 'Ese QR no se puede usar.');
  end if;

  if v_qr.de_otra_persona then
    -- Sin puntos, espacios, ceros adelante ni departamento: el mismo carnet da la misma huella.
    v_carnet := regexp_replace(regexp_replace(upper(coalesce(p_carnet_titular, '')), '[^A-Z0-9]', '', 'g'),
      '^0+|(LP|SC|CB|OR|PT|CH|TJ|BE|PD)$', '', 'g');
    if v_carnet !~ '^[0-9]{4,11}[A-Z]?$' then
      return moderacion.error_live('CARNET_INVALIDO', 'Escribí el número de carnet del titular.');
    end if;
    select encode(extensions.hmac(convert_to(v_carnet, 'UTF8'), clave, 'sha256'), 'hex') into v_huella
      from moderacion.qr_clave;
    if exists (
      select 1 from moderacion.qr_titulares t join public.qr_vendedor q on q.id = t.qr_id
       where t.huella = v_huella
         and (q.vendedor_id <> v_qr.vendedor_id
           or exists (select 1 from moderacion.cuentas m where m.usuario_id = q.vendedor_id))
    ) then
      return moderacion.error_live('TITULAR_NO_DISPONIBLE', 'Ese titular no se puede usar.');
    end if;
    insert into moderacion.qr_titulares (qr_id, huella) values (v_qr.id, v_huella);
  end if;

  -- Se cuenta desde la aprobación, lo más tarde: quien sufrió un robo de cuenta tiene un día entero
  -- desde el último paso, y nunca menos de un día desde la carga.
  v_ahora := clock_timestamp();
  v_rige := case when exists (select 1 from public.qr_vendedor
                               where id = moderacion.qr_vigente(v_qr.vendedor_id) and vence_en > moderacion.hoy())
                 then v_ahora + interval '24 hours' else v_ahora end;
  if v_rige = v_ahora then
    update public.qr_vendedor set estado = 'cancelado' where vendedor_id = v_qr.vendedor_id and estado = 'aprobado';
  end if;
  update public.qr_vendedor
     set estado = 'aprobado', motivo = null, decidido_en = v_ahora, aprobado_en = v_ahora, rige_desde = v_rige
   where id = v_qr.id;
  perform moderacion.descartar_fotos(v_qr.id);
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), v_qr.id, 'qr', 'qr_aprobado', 'Controles confirmados.');
  perform moderacion.pagar_cobros(v_qr.vendedor_id);
  return jsonb_build_object('ok', true, 'estado', 'aprobado', 'rige_desde', v_rige);
end;
$$;

create function public.rechazar_qr_cobro(p_qr_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_qr_admin(p_qr_id);
  v_motivo text := moderacion.limpiar_texto(p_motivo);
  v_estado public.estado_qr;
begin
  if v_error is not null then return v_error; end if;
  select estado into v_estado from public.qr_vendedor where id = p_qr_id;
  if v_estado = 'rechazado' then return jsonb_build_object('ok', true, 'estado', v_estado); end if;
  if v_estado <> 'en_revision' then
    return moderacion.error_live('QR_NO_PENDIENTE', 'Ese QR no está para revisar.');
  end if;
  if char_length(v_motivo) not between 1 and 500 then
    return moderacion.error_live('MOTIVO_OBLIGATORIO', 'Escribí un motivo de hasta 500 caracteres.');
  end if;
  update public.qr_vendedor
     set estado = 'rechazado', motivo = v_motivo, rechazos = rechazos + 1, decidido_en = clock_timestamp()
   where id = p_qr_id;
  perform moderacion.descartar_fotos(p_qr_id);
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), p_qr_id, 'qr', 'qr_rechazado', v_motivo);
  return jsonb_build_object('ok', true, 'estado', 'rechazado');
end;
$$;

-- A pedido del titular: ese QR no recibe más, y los anteriores tampoco vuelven.
create function public.dar_de_baja_qr_cobro(p_qr_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_qr_admin(p_qr_id);
  v_motivo text := moderacion.limpiar_texto(p_motivo);
  v_qr public.qr_vendedor%rowtype;
  v_era_vigente boolean;
begin
  if v_error is not null then return v_error; end if;
  select * into v_qr from public.qr_vendedor where id = p_qr_id;
  if v_qr.estado = 'dado_de_baja' then return jsonb_build_object('ok', true, 'estado', v_qr.estado); end if;
  if char_length(v_motivo) not between 1 and 500 then
    return moderacion.error_live('MOTIVO_OBLIGATORIO', 'Escribí un motivo de hasta 500 caracteres.');
  end if;
  v_era_vigente := exists (select 1 from public.qr_vendedor
    where id = moderacion.qr_vigente(v_qr.vendedor_id) and contenido = v_qr.contenido);
  perform moderacion.descartar_fotos(id) from public.qr_vendedor
    where vendedor_id = v_qr.vendedor_id and contenido = v_qr.contenido;
  update public.qr_vendedor set estado = 'dado_de_baja', motivo = v_motivo, decidido_en = clock_timestamp()
   where vendedor_id = v_qr.vendedor_id and contenido = v_qr.contenido;
  if v_era_vigente then
    update public.qr_vendedor set estado = 'cancelado'
     where vendedor_id = v_qr.vendedor_id and estado = 'aprobado' and rige_desde <= clock_timestamp();
  end if;
  insert into moderacion.eventos (actor_id, objetivo_id, objetivo_tipo, accion, motivo)
  values ((select auth.uid()), p_qr_id, 'qr', 'qr_baja', v_motivo);
  return jsonb_build_object('ok', true, 'estado', 'dado_de_baja');
end;
$$;

create function moderacion.resumen_qr(p_qr public.qr_vendedor) returns jsonb
language sql stable set search_path = ''
as $$
  select case when p_qr.id is null then null else jsonb_build_object(
    'qr_id', p_qr.id, 'estado', p_qr.estado, 'imagen_path', p_qr.imagen_path, 'vence_en', p_qr.vence_en,
    'vencido', p_qr.vence_en <= moderacion.hoy(),
    'por_vencer', p_qr.vence_en <= (moderacion.hoy() + interval '1 month')::date,
    'de_otra_persona', p_qr.de_otra_persona, 'titular_nombre', p_qr.titular_nombre, 'motivo', p_qr.motivo,
    'enviado_en', p_qr.enviado_en, 'revision_vence_en', p_qr.revision_vence_en, 'rige_desde', p_qr.rige_desde,
    'fotos_borradas', case when p_qr.de_otra_persona then p_qr.fotos_borradas_en is not null end,
    'fotos_borradas_en', p_qr.fotos_borradas_en) end;
$$;

-- Lo que ve quien vende: el QR en uso, el que viene y por qué espera su dinero.
create function public.mi_qr_cobro() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_usuario uuid := (select auth.uid());
  v_vigente public.qr_vendedor%rowtype;
  v_nuevo public.qr_vendedor%rowtype;
  v_espera text;
begin
  if v_error is not null then return v_error; end if;
  select * into v_vigente from public.qr_vendedor where id = moderacion.qr_vigente(v_usuario);
  select * into v_nuevo from public.qr_vendedor
   where vendedor_id = v_usuario and estado <> 'cancelado' and id is distinct from v_vigente.id
     and (v_vigente.id is null or created_at > v_vigente.created_at)
   order by created_at desc limit 1;
  v_espera := case
    when moderacion.proveedor_pagos() is distinct from 'simulado' then 'pagos_apagados'
    when v_vigente.vence_en > moderacion.hoy() then null
    when v_nuevo.estado = 'aprobado' then 'por_regir'
    when v_nuevo.estado in ('faltan_fotos', 'en_revision', 'rechazado') then v_nuevo.estado::text
    when v_vigente.id is not null then 'vencido'
    else 'sin_qr' end;
  return jsonb_build_object('ok', true,
    'vigente', moderacion.resumen_qr(v_vigente), 'nuevo', moderacion.resumen_qr(v_nuevo), 'espera', v_espera,
    'esperando', (select coalesce(sum(neto), 0) from public.cobros where vendedor_id = v_usuario and estado = 'por_pagar'),
    'retenido', (select coalesce(sum(neto), 0) from public.cobros
                  where vendedor_id = v_usuario and estado in ('retenido', 'frenado')));
end;
$$;

-- Sin rutas de fotos: se abren de a una con abrir_foto_qr.
create function public.qr_por_comprobar() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin_remata() then
    return moderacion.error_live('NO_AUTORIZADO', 'No podés ver esto.');
  end if;
  return jsonb_build_object('ok', true, 'qrs', coalesce((
    select jsonb_agg(jsonb_build_object(
        'qr_id', q.id, 'vendedor_id', q.vendedor_id, 'vendedor_nombre', u.nombre_completo,
        'vendedor_usuario', u.nombre_usuario, 'de_otra_persona', q.de_otra_persona,
        'titular_nombre', q.titular_nombre, 'imagen_path', q.imagen_path, 'contenido', q.contenido,
        'vence_en', q.vence_en, 'enviado_en', q.enviado_en, 'revision_vence_en', q.revision_vence_en,
        'atrasado', q.revision_vence_en <= clock_timestamp(),
        'rechazos_previos', (select coalesce(sum(a.rechazos), 0) from public.qr_vendedor a where a.vendedor_id = q.vendedor_id),
        'es_cambio', exists (select 1 from public.qr_vendedor a
                              where a.id = moderacion.qr_vigente(q.vendedor_id) and a.vence_en > moderacion.hoy()),
        'retenido', (select coalesce(sum(c.neto), 0) from public.cobros c
                      where c.vendedor_id = q.vendedor_id and c.estado in ('retenido', 'frenado', 'por_pagar')),
        'cuenta_suspendida', exists (select 1 from moderacion.cuentas m where m.usuario_id = q.vendedor_id),
        'puede_revisar', not moderacion.qr_es_parte(q))
      order by q.revision_vence_en)
      from public.qr_vendedor q join public.usuarios u on u.id = q.vendedor_id
     where q.estado = 'en_revision'), '[]'::jsonb));
end;
$$;

-- Deja constancia y abre esa foto, para ese administrador, por 5 minutos.
create function public.abrir_foto_qr(p_qr_id uuid, p_persona text, p_tipo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.tomar_qr_admin(p_qr_id);
  v_path text;
  v_ahora timestamptz;
begin
  if v_error is not null then return v_error; end if;
  select path into v_path from moderacion.qr_fotos
   where qr_id = p_qr_id and persona = p_persona and tipo = p_tipo and descartada_en is null;
  if not found then
    return moderacion.error_live('FOTO_NO_DISPONIBLE', 'Esa foto ya no se puede ver.');
  end if;
  v_ahora := clock_timestamp();
  insert into moderacion.qr_aperturas (path, admin_id, abierta_en, vence_en)
  values (v_path, (select auth.uid()), v_ahora, v_ahora + interval '5 minutes');
  return jsonb_build_object('ok', true, 'path', v_path, 'vence_en', v_ahora + interval '5 minutes');
end;
$$;

-- La usa la política de Storage.
create function public.puede_ver_foto_qr(p_path text) returns boolean
language sql security definer set search_path = '' as $$
  select public.es_admin_remata() and exists (
    select 1 from moderacion.qr_aperturas a
      join moderacion.qr_fotos f on f.path = a.path
      join public.qr_vendedor q on q.id = f.qr_id
     where a.path = p_path and a.admin_id = (select auth.uid()) and a.vence_en > clock_timestamp()
       and f.descartada_en is null and not moderacion.qr_es_parte(q));
$$;
create policy revision_qr_leer on storage.objects for select to authenticated
  using (bucket_id = 'revision-qr' and public.puede_ver_foto_qr(name));

-- Para la tarea que borra por la API de Storage: las ya decididas y las subidas sin usar.
create function public.fotos_qr_para_borrar(p_limite integer default 100) returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
    left join moderacion.qr_fotos f on f.path = o.name
   where o.bucket_id = 'revision-qr'
     and (f.descartada_en is not null or (f.path is null and o.created_at < now() - interval '24 hours'))
   order by o.created_at
   limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;

create function public.confirmar_fotos_qr_borradas(p_paths text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_borradas integer;
  v_qr_ids uuid[];
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.qr', 0));
  with marcadas as (
    update moderacion.qr_fotos f set borrada_en = clock_timestamp()
     where f.path = any (p_paths) and f.descartada_en is not null and f.borrada_en is null
       and not exists (select 1 from storage.objects o where o.bucket_id = 'revision-qr' and o.name = f.path)
    returning f.qr_id
  )
  select count(*), array_agg(distinct qr_id) into v_borradas, v_qr_ids from marcadas;
  update public.qr_vendedor q set fotos_borradas_en = clock_timestamp()
   where q.id = any (v_qr_ids)
     and not exists (select 1 from moderacion.qr_fotos f where f.qr_id = q.id and f.borrada_en is null);
  return jsonb_build_object('ok', true, 'borradas', v_borradas);
end;
$$;

revoke all on function moderacion.validar_imagen_qr(), moderacion.hoy(), moderacion.qr_vigente(uuid),
  moderacion.pagar_cobro(uuid), moderacion.pagar_cobros(uuid), moderacion.liberar_cobro(uuid),
  moderacion.qr_en_uso(text, uuid), moderacion.qr_es_parte(public.qr_vendedor), moderacion.descartar_fotos(uuid),
  moderacion.tomar_qr_admin(uuid), moderacion.resumen_qr(public.qr_vendedor)
  from public, anon, authenticated, service_role;
revoke all on function public.cargar_qr_cobro(text, text, date, boolean, boolean),
  public.enviar_fotos_qr(uuid, text, text[]), public.cancelar_qr_cobro(uuid),
  public.aprobar_qr_cobro(uuid, boolean, boolean, boolean, boolean, text), public.rechazar_qr_cobro(uuid, text),
  public.dar_de_baja_qr_cobro(uuid, text), public.mi_qr_cobro(), public.qr_por_comprobar(),
  public.abrir_foto_qr(uuid, text, text), public.puede_ver_foto_qr(text), public.pagar_cobros_pendientes(),
  public.fotos_qr_para_borrar(integer), public.confirmar_fotos_qr_borradas(text[])
  from public, anon, authenticated, service_role;
grant execute on function public.cargar_qr_cobro(text, text, date, boolean, boolean),
  public.enviar_fotos_qr(uuid, text, text[]), public.cancelar_qr_cobro(uuid),
  public.aprobar_qr_cobro(uuid, boolean, boolean, boolean, boolean, text), public.rechazar_qr_cobro(uuid, text),
  public.dar_de_baja_qr_cobro(uuid, text), public.mi_qr_cobro(), public.qr_por_comprobar(),
  public.abrir_foto_qr(uuid, text, text), public.puede_ver_foto_qr(text)
  to authenticated, service_role;
grant execute on function public.pagar_cobros_pendientes(), public.fotos_qr_para_borrar(integer),
  public.confirmar_fotos_qr_borradas(text[]) to service_role;

select cron.schedule('pagar-cobros-pendientes', '* * * * *', $$select public.pagar_cobros_pendientes()$$);

alter publication supabase_realtime add table public.qr_vendedor;
