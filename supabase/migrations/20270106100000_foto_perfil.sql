-- Foto de perfil: se ve en la cuenta, en la barra y en el chat de los lives.
-- La ruta no lleva el id de la cuenta: el chat no muestra quién es cada autor, y la foto tampoco.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-perfil', 'fotos-perfil', true, 1048576, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy fotos_perfil_subir on storage.objects for insert to authenticated with check (
  bucket_id = 'fotos-perfil' and owner_id = (select auth.uid())::text and (select public.mi_cuenta_remata_habilitada())
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');
-- Para borrar por la API hace falta poder leer la fila propia.
create policy fotos_perfil_leer_propias on storage.objects for select to authenticated using (
  bucket_id = 'fotos-perfil' and owner_id = (select auth.uid())::text);
create policy fotos_perfil_borrar_propias on storage.objects for delete to authenticated using (
  bucket_id = 'fotos-perfil' and owner_id = (select auth.uid())::text);

create function moderacion.validar_foto_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas', 0));
  if exists (select 1 from moderacion.cuentas where usuario_id::text = new.owner_id)
    or not exists (
      select 1 from auth.users a join public.usuarios u on u.id = a.id
      where a.id::text = new.owner_id and a.phone_confirmed_at is not null
    ) then
    raise exception 'No podés subir esta foto.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.fotos.perfil:' || new.owner_id, 0));
  if (select count(*) from storage.objects
       where bucket_id = new.bucket_id and owner_id = new.owner_id
         and created_at > clock_timestamp() - interval '24 hours') >= 20 then
    raise exception 'Llegaste al límite de 20 fotos en 24 horas.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger validar_foto_perfil before insert on storage.objects
  for each row when (new.bucket_id = 'fotos-perfil') execute function moderacion.validar_foto_perfil();

alter table public.usuarios add column foto_perfil text;
comment on column public.usuarios.foto_perfil is 'Ruta en el bucket fotos-perfil; null si no eligió foto.';
alter table public.live_mensajes add column autor_foto text;
grant select (autor_foto) on public.live_mensajes to anon, authenticated;

create function moderacion.foto_perfil_propia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from storage.objects
                  where bucket_id = 'fotos-perfil' and name = new.foto_perfil and owner_id = new.id::text) then
    raise exception 'Esa foto no es tuya.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger usuarios_foto_perfil_propia before insert or update of foto_perfil on public.usuarios
  for each row when (new.foto_perfil is not null) execute function moderacion.foto_perfil_propia();

-- Los mensajes ya enviados siguen a la foto: al quitarla, tampoco queda en el chat.
create function moderacion.foto_perfil_en_chat() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.live_mensajes set autor_foto = new.foto_perfil where usuario_id = new.id;
  return null;
end;
$$;
create trigger usuarios_foto_perfil_en_chat after update of foto_perfil on public.usuarios
  for each row when (old.foto_perfil is distinct from new.foto_perfil) execute function moderacion.foto_perfil_en_chat();

revoke all on function moderacion.validar_foto_perfil(), moderacion.foto_perfil_propia(), moderacion.foto_perfil_en_chat()
  from public, anon, authenticated;

create or replace view public.perfiles_publicos with (security_invoker = false) as
select u.id, u.nombre_completo, u.es_vendedor,
       case when u.mostrar_telefono then u.telefono end as telefono, u.ciudad, u.zona, u.foto_perfil
from public.usuarios as u
where (select auth.uid()) is null or (select public.mi_cuenta_remata_habilitada());

create or replace function public.enviar_mensaje_live(p_live_id uuid, p_texto text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_texto text := regexp_replace(coalesce(p_texto, ''), '^\s+|\s+$', '', 'g');
  v_vendedor_id uuid;
  v_id uuid;
begin
  if v_error is not null then return v_error; end if;
  select vendedor_id into v_vendedor_id from public.lives where id = p_live_id and estado = 'en_vivo' for share;
  if not found then
    return moderacion.error_live('LIVE_NO_ACTIVO', 'El live no está al aire.');
  end if;
  if char_length(v_texto) not between 1 and 200 then
    return moderacion.error_live('MENSAJE_INVALIDO', 'El mensaje tiene que tener entre 1 y 200 caracteres.');
  end if;
  -- Serializa los envíos del mismo usuario para que el límite no se esquive en paralelo.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.live.chat:' || auth.uid()::text, 0));
  if (select count(*) from public.live_mensajes
       where usuario_id = auth.uid() and created_at > clock_timestamp() - interval '10 seconds') >= 5 then
    return moderacion.error_live('LIMITE_MENSAJES', 'Estás escribiendo muy rápido. Esperá unos segundos.');
  end if;
  insert into public.live_mensajes (live_id, usuario_id, autor_nombre, texto, es_vendedor, es_moderador, autor_foto)
  values (p_live_id, auth.uid(), moderacion.nombre_corto(auth.uid()), v_texto, v_vendedor_id = auth.uid(),
    moderacion.permiso_live(p_live_id, 'chat'),
    (select foto_perfil from public.usuarios where id = auth.uid()))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'mensaje_id', v_id);
end;
$function$;
