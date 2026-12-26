-- Borrado de las fotos privadas que ya no hacen falta: los carnets apenas se decide y las fotos de
-- órdenes sin usar. La base avisa a la web, que borra por la API de Storage (POST /api/pagos/limpieza).
-- Se activa cargando dos secretos en Supabase Vault; sin ellos no hace nada:
--   pagos_limpieza_url     URL completa del endpoint de limpieza de la web desplegada
--   pagos_limpieza_secret  el mismo valor que PAGOS_LIMPIEZA_SECRET en la web (32+ caracteres)

-- Suma las que ya se borraron pero quedaron sin confirmar porque la corrida se cortó.
create or replace function public.fotos_qr_para_borrar(p_limite integer default 100) returns setof text
language sql stable security definer set search_path = '' as $$
  select t.path from (
    select o.name as path, o.created_at as desde from storage.objects o
      left join moderacion.qr_fotos f on f.path = o.name
     where o.bucket_id = 'revision-qr'
       and (f.descartada_en is not null or (f.path is null and o.created_at < now() - interval '24 hours'))
    union all
    select f.path, f.descartada_en from moderacion.qr_fotos f
     where f.descartada_en is not null and f.borrada_en is null
       and not exists (select 1 from storage.objects o where o.bucket_id = 'revision-qr' and o.name = f.path)
  ) t
  order by t.desde
  limit greatest(1, least(coalesce(p_limite, 100), 1000));
$$;

create function moderacion.avisar_limpieza_pagos() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secreto text;
begin
  if not exists (select 1 from public.fotos_qr_para_borrar(1))
    and not exists (select 1 from public.evidencia_huerfana(1)) then return; end if;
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
revoke all on function moderacion.avisar_limpieza_pagos() from public, anon, authenticated, service_role;

select cron.schedule('limpiar-fotos-pagos', '* * * * *', $$select moderacion.avisar_limpieza_pagos()$$);
