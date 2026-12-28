-- Registro de vistas de lives y subastas (odd/tasks/vistas.md S2, S3, S5, S6, S7).
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.ver(t text, ids int[], visitante int default null) returns void language sql
as $$ select public.registrar_vistas(t, (select array_agg(pg_temp.uid(i) order by n)
  from unnest(ids) with ordinality as u(i, n)), pg_temp.uid(visitante)) $$;
create function pg_temp.total(t text, o int, c boolean) returns int language sql
as $$ select coalesce((select personas from moderacion.vistas_total
  where tipo = t and objetivo_id = pg_temp.uid(o) and con_cuenta = c), 0) $$;
create function pg_temp.detalle(t text, o int) returns int language sql
as $$ select count(*)::int from moderacion.vistas where tipo = t and objetivo_id = pg_temp.uid(o) $$;

-- 7001..7003 venden, 7004 y 7005 miran, 7006 en revisión, 7007 baneada.
insert into auth.users(id, phone_confirmed_at)
select pg_temp.uid(n), now() from generate_series(7001,7007) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7600' || n, 'Persona ' || n from generate_series(7001,7007) as n;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(7006), 'en_revision'), (pg_temp.uid(7007), 'baneada');
insert into public.lives(id, vendedor_id, titulo, estado, iniciado_en, finalizado_en) values
  (pg_temp.uid(7101), pg_temp.uid(7001), 'Al aire', 'en_vivo', now(), null),
  (pg_temp.uid(7102), pg_temp.uid(7002), 'Preparando', 'preparando', null, null),
  (pg_temp.uid(7103), pg_temp.uid(7003), 'Terminado', 'finalizado', now(), now()),
  (pg_temp.uid(7104), pg_temp.uid(7002), 'Terminado hace 29 días', 'finalizado', now() - interval '29 days', now() - interval '29 days'),
  (pg_temp.uid(7105), pg_temp.uid(7002), 'Terminado hace 31 días', 'finalizado', now() - interval '31 days', now() - interval '31 days');
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
select pg_temp.uid(n + 100), pg_temp.uid(7001), 'otros', 'otros-otros', 'Cosa ' || n, 'buen_estado', 'borrador', 100
  from generate_series(7201,7208) as n;
insert into public.subastas(id, producto_id, vendedor_id, estado, precio_actual, inicia_en, finaliza_en, finalizada_real_en)
select pg_temp.uid(s.n), pg_temp.uid(s.n + 100), pg_temp.uid(7001), s.estado::public.estado_subasta, 100,
       now() - interval '60 days', now() + s.fin, now() + s.real
  from (values (7201, 'activa', interval '1 day', null::interval),
               (7202, 'finalizada', interval '-1 hour', interval '-1 hour'),
               (7203, 'pausada', interval '1 day', null),
               (7204, 'programada', interval '1 day', null),
               (7205, 'activa', interval '-1 minute', null),
               (7206, 'finalizada', interval '-29 days', interval '-29 days'),
               (7207, 'finalizada', interval '-40 days', interval '-31 days'),
               (7208, 'cancelada', interval '-31 days', null)) as s(n, estado, fin, real);

-- Permisos.
select ok(has_function_privilege(r, 'public.registrar_vistas(text,uuid[],uuid)', 'execute'), r || ' registra')
  from unnest(array['anon','authenticated']) as r;
select ok(not has_function_privilege(r, 'moderacion.limpiar_vistas()', 'execute'), r || ' no limpia')
  from unnest(array['anon','authenticated','service_role']) as r;
select ok(not has_table_privilege(r, t, 'select,insert,update,delete,truncate'), r || ' no accede a ' || t)
  from unnest(array['anon','authenticated','service_role']) as r,
       unnest(array['moderacion.vistas','moderacion.vistas_total']) as t;
select ok((select bool_and(relrowsecurity) from pg_class where oid in
  ('moderacion.vistas'::regclass, 'moderacion.vistas_total'::regclass)), 'RLS en las dos tablas');
select is((select count(*)::int from pg_policies where schemaname = 'moderacion' and tablename in ('vistas','vistas_total')),
  0, 'sin políticas');
select is((select command from cron.job where jobname = 'limpiar-vistas'), 'select moderacion.limpiar_vistas()', 'tarea programada');
select ok((select schedule ~ '^\d+ \d+ \* \* \*$' from cron.job where jobname = 'limpiar-vistas'), 'una vez por día');

-- Una vez por persona; con y sin cuenta por separado.
set local role anon;
select pg_temp.como(null);
select lives_ok($$ select pg_temp.ver('live', array[7101,7101], 7901) $$, 'sin cuenta, con ids repetidos');
select pg_temp.ver('live', array[7101], 7901);
select pg_temp.ver('subasta', array[7201], 7901);
reset role;
select is(pg_temp.total('live', 7101, false), 1, 'el visitante cuenta una vez');
select is(pg_temp.total('subasta', 7201, false), 1, 'también en subastas');
set local role anon;
select pg_temp.ver('live', array[7101], 7902);
reset role;
select is(pg_temp.total('live', 7101, false), 2, 'otro visitante suma');
set local role authenticated;
select pg_temp.como(7004);
select pg_temp.ver('live', array[7101], 7903);
select pg_temp.ver('live', array[7101], 7904);
select pg_temp.ver('live', array[7101]);
select pg_temp.ver('subasta', array[7201]);
select pg_temp.ver('subasta', array[7201]);
select pg_temp.como(7005);
select pg_temp.ver('live', array[7101]);
reset role;
select is(pg_temp.total('live', 7101, true), 2, 'con cuenta: una vez por usuario aunque cambie el visitante');
select is(pg_temp.total('live', 7101, false), 2, 'con sesión se ignora el visitante');
select is(pg_temp.total('subasta', 7201, true), 1, 'subasta con cuenta');
select is(pg_temp.detalle('live', 7101), 4, 'un detalle por persona');
select is((select persona from moderacion.vistas where tipo = 'subasta' and con_cuenta), pg_temp.uid(7004), 'con cuenta se guarda el usuario');

-- Un número de visitante igual a un usuario no le quita su vista.
set local role anon;
select pg_temp.como(null);
select pg_temp.ver('subasta', array[7201], 7005);
set local role authenticated;
select pg_temp.como(7005);
select pg_temp.ver('subasta', array[7201]);
reset role;
select is(pg_temp.total('subasta', 7201, true), 2, 'las dos identidades no se pisan');

-- El vendedor y las cuentas restringidas no suman.
set local role authenticated;
select pg_temp.como(7001);
select pg_temp.ver('live', array[7101], 7905);
select pg_temp.ver('subasta', array[7201], 7905);
select pg_temp.como(7006);
select pg_temp.ver('live', array[7101], 7906);
select pg_temp.ver('subasta', array[7201], 7906);
select pg_temp.como(7007);
select pg_temp.ver('live', array[7101], 7907);
reset role;
select is(array[pg_temp.total('live', 7101, true), pg_temp.total('subasta', 7201, true),
  pg_temp.total('live', 7101, false), pg_temp.total('subasta', 7201, false)], array[2,2,2,2],
  'ni el vendedor ni las restringidas, tampoco como anónimos');

-- Solo lives al aire y subastas activas.
set local role anon;
select pg_temp.como(null);
select pg_temp.ver('live', array[7102,7103,7201], 7908);
select pg_temp.ver('subasta', array[7202,7203,7204,7205,7101], 7908);
reset role;
select is((select count(*)::int from moderacion.vistas where persona = pg_temp.uid(7908)), 0,
  'preparando, finalizado, pausada, programada, vencida y tipo cruzado no cuentan');

-- Entradas raras: se ignoran sin error.
set local role anon;
select lives_ok($$ select public.registrar_vistas('live', null, pg_temp.uid(7909)) $$, 'ids nulos');
select lives_ok($$ select public.registrar_vistas('live', '{}', pg_temp.uid(7909)) $$, 'lista vacía');
select lives_ok($$ select public.registrar_vistas('live', array[null]::uuid[], pg_temp.uid(7909)) $$, 'id nulo');
select lives_ok($$ select public.registrar_vistas('otro', array[pg_temp.uid(7101)], pg_temp.uid(7909)) $$, 'tipo desconocido');
select lives_ok($$ select public.registrar_vistas(null, array[pg_temp.uid(7101)], pg_temp.uid(7909)) $$, 'tipo nulo');
select lives_ok($$ select public.registrar_vistas('live', array[pg_temp.uid(7101)], null) $$, 'sin visitante');
reset role;
select is(pg_temp.detalle('live', 7101), 4, 'nada de eso cuenta');
set local role anon;
select lives_ok($$ select public.registrar_vistas('live', array[null, pg_temp.uid(7101)], pg_temp.uid(7909)) $$, 'nulo junto a uno válido');
reset role;
select is(pg_temp.total('live', 7101, false), 3, 'el válido cuenta');

-- Hasta 50 ids por pedido.
set local role anon;
select lives_ok($$ select public.registrar_vistas('live',
  array_fill(gen_random_uuid(), array[50]) || pg_temp.uid(7101), pg_temp.uid(7910)) $$, 'pedido pasado de tamaño');
reset role;
select is(pg_temp.total('live', 7101, false), 3, 'el id 51 se ignora');
set local role anon;
select public.registrar_vistas('live', array_fill(gen_random_uuid(), array[49]) || pg_temp.uid(7101), pg_temp.uid(7910));
reset role;
select is(pg_temp.total('live', 7101, false), 4, 'el id 50 cuenta');

-- Tope: 300 vistas nuevas por visitante y por hora.
insert into moderacion.vistas(tipo, objetivo_id, persona, con_cuenta, vista_en)
select 'live', gen_random_uuid(), pg_temp.uid(7911), false, now() - interval '59 minutes' from generate_series(1,299);
insert into moderacion.vistas(tipo, objetivo_id, persona, con_cuenta, vista_en)
select 'live', gen_random_uuid(), pg_temp.uid(7912), false, now() - interval '61 minutes' from generate_series(1,300);
set local role anon;
select pg_temp.ver('live', array[7101], 7911);
select pg_temp.ver('subasta', array[7201], 7911);
select pg_temp.ver('live', array[7101], 7912);
reset role;
select is((select count(*)::int from moderacion.vistas where persona = pg_temp.uid(7911)), 300, 'la 300 entra y la 301 no');
select is(array[pg_temp.total('live', 7101, false), pg_temp.total('subasta', 7201, false)], array[6,2],
  'el total no suma lo que pasa el tope; lo de hace más de una hora no cuenta para el tope');
delete from moderacion.vistas where ctid =
  (select ctid from moderacion.vistas where persona = pg_temp.uid(7911) and vista_en < now() limit 1);
insert into public.lives(id, vendedor_id, titulo, estado, iniciado_en) values
  (pg_temp.uid(7106), pg_temp.uid(7004), 'Otro al aire', 'en_vivo', now()),
  (pg_temp.uid(7107), pg_temp.uid(7005), 'Uno más', 'en_vivo', now());
set local role anon;
select pg_temp.ver('live', array[7107,7106], 7911);
reset role;
select is((select count(*)::int from moderacion.vistas where persona = pg_temp.uid(7911)), 300,
  'con un lugar libre entra solo una de dos');
select is(pg_temp.total('live', 7106, false) + pg_temp.total('live', 7107, false), 1, 'y suma una sola');
insert into moderacion.vistas(tipo, objetivo_id, persona, con_cuenta)
select 'live', gen_random_uuid(), pg_temp.uid(7002), true from generate_series(1,300);
set local role authenticated;
select pg_temp.como(7002);
select pg_temp.ver('live', array[7106]);
reset role;
select is(pg_temp.total('live', 7106, true), 1, 'el tope es para anónimos');

-- Limpieza: borra el detalle viejo y los huérfanos; los totales quedan.
insert into moderacion.vistas(tipo, objetivo_id, persona, con_cuenta)
select t, pg_temp.uid(o), pg_temp.uid(7913), false
  from (values ('live',7103), ('live',7104), ('live',7105), ('live',7999),
               ('subasta',7206), ('subasta',7207), ('subasta',7208), ('subasta',7999)) as v(t, o);
insert into moderacion.vistas_total(tipo, objetivo_id, con_cuenta, personas)
values ('live', pg_temp.uid(7105), false, 1), ('subasta', pg_temp.uid(7207), false, 1);
select moderacion.limpiar_vistas();
select is((select array_agg(tipo || ':' || right(objetivo_id::text, 4) order by tipo, objetivo_id)
             from moderacion.vistas where persona = pg_temp.uid(7913)),
  array['live:7103','live:7104','subasta:7206'], 'queda lo terminado hace menos de 30 días');
select is(pg_temp.detalle('live', 7101) > 0 and pg_temp.detalle('subasta', 7201) > 0, true, 'lo abierto queda');
select is(array[pg_temp.total('live', 7105, false), pg_temp.total('subasta', 7207, false), pg_temp.total('live', 7101, false)],
  array[1,1,6], 'los totales quedan');
set local role anon;
select pg_temp.como(null);
select pg_temp.ver('live', array[7105], 7913);
select pg_temp.ver('subasta', array[7207], 7913);
reset role;
select is(array[pg_temp.total('live', 7105, false), pg_temp.total('subasta', 7207, false)], array[1,1],
  'lo borrado no se vuelve a contar');

select * from finish();
rollback;
