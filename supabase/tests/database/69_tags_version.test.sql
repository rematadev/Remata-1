-- Un guardado de tags atrasado se rechaza (odd/tasks/cierre-cinco.md S4).
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.guardar(l int, t text[], v bigint) returns jsonb language sql
as $$ select public.guardar_tags_live(pg_temp.uid(l), t, v) $$;
create function pg_temp.tags(l int) returns text[] language sql
as $$ select coalesce(array_agg(tag order by orden), '{}') from public.live_tags where live_id = pg_temp.uid(l) $$;
create function pg_temp.viejo(v int) returns jsonb language sql
as $$ select jsonb_build_object('ok', false, 'codigo', 'TAGS_DESACTUALIZADOS',
  'error', 'Tus tags cambiaron mientras tanto. Volvé a guardarlos.', 'version', v) $$;

insert into auth.users(id, phone_confirmed_at)
select pg_temp.uid(n), now() from generate_series(6901,6903) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7600' || n, 'Vendedor ' || n from generate_series(6901,6903) as n;
insert into public.lives(id, vendedor_id, titulo, estado, iniciado_en) values
  (pg_temp.uid(6911), pg_temp.uid(6901), 'Uno', 'en_vivo', now()),
  (pg_temp.uid(6912), pg_temp.uid(6902), 'Dos', 'finalizado', now());

select is((select count(*)::int from pg_proc where oid::regproc::text like '%guardar_tags_live'), 1, 'una sola versión de la función');
select ok(not has_function_privilege('anon', 'public.guardar_tags_live(uuid,text[],bigint)', 'execute')
      and has_function_privilege('authenticated', 'public.guardar_tags_live(uuid,text[],bigint)', 'execute'), 'solo con sesión');
select ok(not has_table_privilege(r, 'moderacion.live_tags_version', 'select,insert,update,delete,truncate'), r || ' no accede a la versión')
  from unnest(array['anon','authenticated','service_role']) as r;
select ok((select relrowsecurity from pg_class where oid = 'moderacion.live_tags_version'::regclass), 'con RLS');

set local role authenticated;
select pg_temp.como(6901);
select is(pg_temp.guardar(6911, array['uno'], 0), '{"ok":true,"tags":["uno"],"version":1}'::jsonb, 'la primera versión es 0');
select is(pg_temp.guardar(6911, array['viejo'], 0), pg_temp.viejo(1), 'atrasado: se rechaza');
select is(pg_temp.guardar(6911, array['x'], 0), pg_temp.viejo(1), 'atrasado e inválido: primero la versión');
select is(pg_temp.guardar(6911, array['futuro'], 9), pg_temp.viejo(1), 'una versión que no existe tampoco');
select is(pg_temp.tags(6911), array['uno'], 'los rechazos no cambian nada');
select is(pg_temp.guardar(6911, array['x'], 1)->>'codigo', 'TAGS_INVALIDOS', 'al día pero inválido');
select is(pg_temp.guardar(6911, array['dos'], 1), '{"ok":true,"tags":["dos"],"version":2}'::jsonb, 'un rechazo no gasta versión');
select is(public.guardar_tags_live(pg_temp.uid(6911), array['anterior']),
  '{"ok":true,"tags":["anterior"],"version":3}'::jsonb, 'sin versión, como la web publicada');
select is(pg_temp.guardar(6911, '{}', 2), pg_temp.viejo(3), 'y deja atrasado al que venía con versión');
select is(pg_temp.guardar(6911, '{}', null), '{"ok":true,"tags":[],"version":4}'::jsonb, 'null explícito también');

select pg_temp.como(6903);
select is(pg_temp.guardar(6911, array['ajeno'], 0), '{"ok":false,"codigo":"LIVE_NO_ENCONTRADO","error":"Live no encontrado."}'::jsonb,
  'otro vendedor no se entera de la versión');
select pg_temp.como(null);
select is(pg_temp.guardar(6911, '{}', 4)->>'codigo', 'SIN_SESION', 'sin sesión');
select pg_temp.como(6902);
select is(pg_temp.guardar(6912, '{}', 5)->>'codigo', 'ESTADO_LIVE', 'finalizado, antes que la versión');
set local role anon;
select throws_ok($$select pg_temp.guardar(6911, '{}', 4)$$, '42501', null, 'anon no la ejecuta');

reset role;
select is((select version from moderacion.live_tags_version where live_id = pg_temp.uid(6911)), 4::bigint, 'versión guardada');
delete from public.lives where id = pg_temp.uid(6911);
select is((select count(*)::int from moderacion.live_tags_version), 0, 'se borra con el live');

select * from finish();
rollback;
