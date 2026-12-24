-- Corte automático del video: al finalizar un live que todavía tiene canal, la base avisa a la web,
-- que detiene y borra el canal (POST /api/lives/limpieza).
-- Se activa cargando dos secretos en Supabase Vault; sin ellos no hace nada:
--   lives_limpieza_url     URL completa del endpoint de limpieza de la web desplegada
--   lives_limpieza_secret  el mismo valor que LIVES_LIMPIEZA_SECRET en la web (32+ caracteres)
create extension if not exists pg_net;

-- pg_net envía después del commit, así que nadie espera la respuesta.
create function moderacion.avisar_limpieza_lives() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secreto text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'lives_limpieza_url';
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'lives_limpieza_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secreto, '') = '' then return; end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secreto),
    timeout_milliseconds := 10000
  );
exception when others then
  -- Solo el SQLSTATE: el mensaje podría traer la URL o el secreto.
  raise warning 'avisar_limpieza_lives: SQLSTATE %', sqlstate;
end;
$$;

create function moderacion.cortar_video_live() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.live_canales where live_id = new.id) then
    perform moderacion.avisar_limpieza_lives();
  end if;
  return new;
end;
$$;

create trigger cortar_video_live after update of estado on public.lives
for each row when (new.estado = 'finalizado' and old.estado <> 'finalizado')
execute function moderacion.cortar_video_live();

create function moderacion.reintentar_limpieza_lives() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.live_canales c join public.lives l on l.id = c.live_id where l.estado = 'finalizado'
  ) then
    perform moderacion.avisar_limpieza_lives();
  end if;
end;
$$;

revoke all on function moderacion.avisar_limpieza_lives(), moderacion.cortar_video_live(),
  moderacion.reintentar_limpieza_lives() from public, anon, authenticated, service_role;

select cron.schedule(
  'reintentar-limpieza-lives',
  '* * * * *',
  $$select moderacion.reintentar_limpieza_lives()$$
);
