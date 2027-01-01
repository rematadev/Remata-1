-- Aviso por correo cuando Remata responde una apelación. Solo avisa: la respuesta se lee en Remata.
-- Usa el mismo camino que la limpieza de fotos: la base llama a la web con el secreto que ya tiene.

alter table moderacion.apelaciones
  add column correo_intentos smallint not null default 0,
  add column correo_tomado_en timestamptz,
  add column correo_enviado_en timestamptz;

-- Hasta 5 intentos, separados, y nada que tenga más de tres días.
create function moderacion.apelaciones_por_avisar() returns setof uuid
language sql stable set search_path = '' as $$
  select id from moderacion.apelaciones
   where resultado is not null and correo is not null and correo_enviado_en is null
     and correo_intentos < 5 and respondida_en > now() - interval '3 days'
     and (correo_tomado_en is null or correo_tomado_en < now() - interval '5 minutes')
   order by respondida_en;
$$;

-- Los anota como tomados: dos llamadas a la vez no mandan el mismo.
create function public.tomar_correos_apelacion(p_limite integer default 10) returns table(id uuid, correo text)
language sql security definer set search_path = '' as $$
  update moderacion.apelaciones a set correo_intentos = a.correo_intentos + 1, correo_tomado_en = now()
   where a.id in (select b.id from moderacion.apelaciones b
                   where b.id in (select moderacion.apelaciones_por_avisar())
                   order by b.respondida_en limit least(greatest(p_limite, 1), 50) for update skip locked)
  returning a.id, a.correo;
$$;

create function public.confirmar_correo_apelacion(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update moderacion.apelaciones set correo_enviado_en = now() where id = p_id and correo_enviado_en is null;
$$;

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
    and not exists (select 1 from moderacion.apelaciones_por_avisar()) then return; end if;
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

revoke all on function moderacion.apelaciones_por_avisar(), public.tomar_correos_apelacion(integer),
  public.confirmar_correo_apelacion(uuid) from public, anon, authenticated, service_role;
grant execute on function public.tomar_correos_apelacion(integer), public.confirmar_correo_apelacion(uuid) to service_role;
