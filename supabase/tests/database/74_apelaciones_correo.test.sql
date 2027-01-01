-- Aviso por correo de una apelación respondida.
begin;
select no_plan();

select ok(has_function_privilege('service_role', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
    and not has_function_privilege('anon', f, 'execute'), 'solo el servidor: ' || f)
  from unnest(array['public.tomar_correos_apelacion(integer)', 'public.confirmar_correo_apelacion(uuid)']) f;

create function pg_temp.uid(n int) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into auth.users (id, email, raw_user_meta_data) select pg_temp.uid(n), n || '@t.example', '{}' from generate_series(7401, 7405) n;
insert into public.usuarios (id, telefono, nombre_completo, nombre_usuario)
select pg_temp.uid(n), '7340' || n, 'Persona Correo' || n, 'correo_' || n from generate_series(7401, 7405) n;
insert into moderacion.eventos (id, actor_id, objetivo_id, objetivo_tipo, accion, motivo) overriding system value
select -n, pg_temp.uid(7401), pg_temp.uid(n), 'cuenta', 'en_revision', 'Avisos repetidos.' from generate_series(7401, 7405) n;

-- 1: para avisar. 2: sin correo. 3: sin responder. 4: respondida hace mucho. 5: para avisar, más nueva.
insert into moderacion.apelaciones (decision_id, usuario_id, texto, correo, resultado, respuesta, respondida_por, respondida_en)
select -n, pg_temp.uid(n), repeat('a', 30), case when n <> 7402 then n || '@t.example' end,
  case when n <> 7403 then 'mantenida' end, case when n <> 7403 then 'Listo.' end,
  case when n <> 7403 then pg_temp.uid(7401) end,
  case n when 7403 then null when 7404 then now() - interval '4 days' when 7405 then now() else now() - interval '1 hour' end
  from generate_series(7401, 7405) n;
create function pg_temp.tomar(l int default 10) returns text language sql as
  $$ select string_agg(correo, ',' order by correo) from public.tomar_correos_apelacion(l) $$;

select is(pg_temp.tomar(1), '7401@t.example', 'de a uno, la más vieja primero');
select is(pg_temp.tomar(), '7405@t.example', 'la tomada no sale otra vez');
select is(pg_temp.tomar(), null, 'nada más por ahora');
update moderacion.apelaciones set correo_tomado_en = now() - interval '6 minutes' where correo_tomado_en is not null;
select public.confirmar_correo_apelacion(id) from moderacion.apelaciones where usuario_id = pg_temp.uid(7401);
select is(pg_temp.tomar(), '7405@t.example', 'sin confirmar se reintenta; la confirmada no');
update moderacion.apelaciones set correo_tomado_en = null, correo_intentos = 5 where usuario_id = pg_temp.uid(7405);
select is(pg_temp.tomar(), null, 'a los cinco intentos se deja');

delete from net.http_request_queue;
delete from vault.secrets where name in ('pagos_limpieza_url', 'pagos_limpieza_secret');
select vault.create_secret('http://web.invalid/api/pagos/limpieza', 'pagos_limpieza_url');
select vault.create_secret('secreto-de-prueba-de-32-caracteres!!', 'pagos_limpieza_secret');
select moderacion.avisar_limpieza_pagos();
select is((select count(*)::int from net.http_request_queue), 0, 'sin nada pendiente no llama a la web');
update moderacion.apelaciones set correo_intentos = 0 where usuario_id = pg_temp.uid(7405);
select moderacion.avisar_limpieza_pagos();
select is((select count(*)::int from net.http_request_queue), 1, 'con un correo pendiente, sí');

select * from finish();
rollback;
