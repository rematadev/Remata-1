-- "Verificado por Remata": fotos privadas, envío, revisión, nombre, suspensión, borrado y lectura pública.
begin;
select no_plan();

delete from vault.secrets where name in ('pagos_limpieza_url','pagos_limpieza_secret');
delete from net.http_request_queue;

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.cod(x jsonb) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'estado', x->>'ok') $$;
create function pg_temp.foto(n int, f int) returns text language sql
as $$ select pg_temp.uid(n) || '/' || pg_temp.uid(f) || '.jpg' $$;
create function pg_temp.subir(ruta text, hace interval default '0') returns void language sql security definer
as $$ insert into storage.objects(bucket_id, name, created_at) values ('verificaciones', ruta, now() - hace) $$;
-- Sube base+1..base+3 y devuelve sus rutas.
create function pg_temp.tres(n int, base int) returns text[] language plpgsql as $$
declare r text[] := '{}'; f int;
begin
  perform pg_temp.como(n);
  for f in 1..3 loop
    if not exists (select 1 from storage.objects where bucket_id = 'verificaciones' and name = pg_temp.foto(n, base + f)) then
      perform pg_temp.subir(pg_temp.foto(n, base + f));
    end if;
    r := r || pg_temp.foto(n, base + f);
  end loop;
  return r;
end $$;
create function pg_temp.mandar(n int, a text, r text, s text) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.enviar_verificacion(a, r, s));
end $$;
create function pg_temp.enviar(n int, base int) returns text language plpgsql as $$
declare r text[];
begin
  r := pg_temp.tres(n, base);
  return pg_temp.mandar(n, r[1], r[2], r[3]);
end $$;
create function pg_temp.ped(n int) returns uuid language sql security definer
as $$ select id from moderacion.verificaciones where usuario_id = pg_temp.uid(n) order by enviado_en desc limit 1 $$;
create function pg_temp.est(n int) returns text language sql security definer
as $$ select estado from moderacion.verificaciones where id = pg_temp.ped(n) $$;
-- Fotos del último pedido todavía sin descartar.
create function pg_temp.vivas(n int) returns int language sql security definer
as $$ select count(*)::int from moderacion.verificacion_fotos where verificacion_id = pg_temp.ped(n) and descartada_en is null $$;
create function pg_temp.abrir(n int, foto text, admin int default 6606) returns text language plpgsql as $$
declare x jsonb;
begin
  perform pg_temp.como(admin);
  x := public.abrir_foto_verificacion(pg_temp.ped(n), foto);
  return coalesce(x->>'codigo', x->>'path');
end $$;
create function pg_temp.abrir_todas(n int, admin int default 6606) returns void language sql
as $$ select pg_temp.abrir(n, f, admin) from unnest(array['anverso','reverso','selfie']) f $$;
create function pg_temp.aprobar(n int, carnet text, admin int default 6606,
  a boolean default true, b boolean default true, c boolean default true) returns text language plpgsql as $$
begin
  perform pg_temp.como(admin);
  return pg_temp.cod(public.aprobar_verificacion(pg_temp.ped(n), a, b, c, carnet));
end $$;
create function pg_temp.rechazar(n int, motivo text, admin int default 6606) returns text language plpgsql as $$
begin
  perform pg_temp.como(admin);
  return pg_temp.cod(public.rechazar_verificacion(pg_temp.ped(n), motivo));
end $$;
create function pg_temp.quitar(n int, motivo text, admin int default 6606) returns text language plpgsql as $$
begin
  perform pg_temp.como(admin);
  return pg_temp.cod(public.quitar_verificacion(pg_temp.uid(n), motivo));
end $$;
create function pg_temp.cancelar(n int) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.cancelar_verificacion());
end $$;
create function pg_temp.mio(n int) returns jsonb language plpgsql as $$
begin
  perform pg_temp.como(n);
  return public.mi_verificacion();
end $$;
create function pg_temp.lista(estado text, admin int default 6606) returns jsonb language plpgsql as $$
begin
  perform pg_temp.como(admin);
  return public.verificaciones_admin(estado);
end $$;
create function pg_temp.insignia(n int) returns boolean language sql
as $$ select exists (select 1 from public.cuentas_verificadas(array[pg_temp.uid(n)])) $$;
create function pg_temp.suspender(n int, si boolean default true) returns void language plpgsql security definer as $$
begin
  if si then insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(n), 'en_revision');
  else delete from moderacion.cuentas where usuario_id = pg_temp.uid(n); end if;
end $$;
create function pg_temp.envejecer_envios(n int) returns void language sql security definer
as $$ update moderacion.verificaciones set enviado_en = enviado_en - interval '25 hours' where usuario_id = pg_temp.uid(n) $$;
create function pg_temp.visibles(n int) returns int language plpgsql as $$
begin
  perform pg_temp.como(n);
  return (select count(*) from storage.objects where bucket_id = 'verificaciones');
end $$;
create function pg_temp.para_borrar() returns text[] language sql security definer
as $$ select array(select f from public.verificaciones_para_borrar(1000) f order by 1) $$;

-- 6601, 6602, 6605, 6608 personas; 6603 sin celular; 6604 sin apellido; 6606 y 6607 administran.
insert into auth.users(id, phone_confirmed_at)
select pg_temp.uid(n), case when n <> 6603 then now() end from generate_series(6601, 6608) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre, apellido)
select pg_temp.uid(n), '7100' || n, x.nombre || ' ' || coalesce(x.apellido, 'Sinapellido'), x.nombre, x.apellido
  from (values (6601,'Ana','Vargas'), (6602,'Beto','Rojas'), (6603,'Carla','Paz'), (6604,'Dino',null),
               (6605,'Elsa','Rios'), (6606,'Fabio','Admin'), (6607,'Gina','Admin'), (6608,'Hugo','Soto'))
       as x(n, nombre, apellido);
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(6606)), (pg_temp.uid(6607));

-- Estructura y permisos.
select results_eq($$select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'verificaciones'$$,
  $$values (false, 5242880::bigint, array['image/jpeg'])$$, 'bucket privado, 5 MB, solo JPEG');
select results_eq($$select cmd::text from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname like 'verificaciones%' order by 1$$, $$values ('INSERT'), ('SELECT')$$, 'sin políticas de update ni delete');
select is((select count(*)::int from unnest(array['verificaciones','verificacion_fotos','verificacion_aperturas','verificacion_clave']) t,
    unnest(array['anon','authenticated','service_role']) r
   where has_table_privilege(r, 'moderacion.' || t, 'select,insert,update,delete')), 0, 'ningún rol de la API toca las tablas');
select is((select count(*)::int from pg_class where relnamespace = 'moderacion'::regnamespace
    and relname like 'verificacion%' and relkind = 'r' and relrowsecurity), 4, 'RLS en las cuatro');

create temp table permisos(firma text, anon boolean, auth boolean, servicio boolean);
insert into permisos values
  ('public.mi_verificacion()', false, true, false),
  ('public.enviar_verificacion(text,text,text)', false, true, false),
  ('public.cancelar_verificacion()', false, true, false),
  ('public.verificaciones_admin(text)', false, true, false),
  ('public.abrir_foto_verificacion(uuid,text)', false, true, false),
  ('public.puede_ver_foto_verificacion(text)', false, true, false),
  ('public.aprobar_verificacion(uuid,boolean,boolean,boolean,text)', false, true, false),
  ('public.rechazar_verificacion(uuid,text)', false, true, false),
  ('public.quitar_verificacion(uuid,text)', false, true, false),
  ('public.cuentas_verificadas(uuid[])', true, true, false),
  ('public.verificaciones_para_borrar(integer)', false, false, true),
  ('public.confirmar_verificaciones_borradas(text[])', false, false, true),
  ('moderacion.avisar_limpieza_pagos()', false, false, false),
  ('moderacion.cancelar_pedido_verificacion(uuid)', false, false, false),
  ('moderacion.descartar_fotos_verificacion(uuid)', false, false, false),
  ('moderacion.tomar_verificacion_admin(uuid)', false, false, false),
  ('moderacion.traba_verificacion(uuid)', false, false, false);
select results_eq(
  $$select firma, has_function_privilege('anon', firma, 'execute'), has_function_privilege('authenticated', firma, 'execute'),
      has_function_privilege('service_role', firma, 'execute') from permisos order by 1$$,
  $$select * from permisos order by 1$$, 'permisos de cada función por rol');
select is((select count(*)::int from pg_proc p join permisos x on p.oid = x.firma::regprocedure
    where x.firma like 'public.%' and (not p.prosecdef or p.proconfig is distinct from array['search_path=""'])),
  0, 'todas security definer con search_path vacío');

-- Roles reales.
set local role anon;
select throws_ok('select public.mi_verificacion()', '42501', null, 'anon no consulta su estado');
select is((select count(*)::int from public.cuentas_verificadas(array[pg_temp.uid(6601)])), 0, 'anon sí consulta la insignia');
select throws_like($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.foto(6601, 1001))$$,
  '%row-level security%', 'anon no sube, y el error no dice nada de la cuenta');
select throws_like($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.foto(6603, 1001))$$,
  '%row-level security%', 'mismo error si la cuenta no está habilitada');
reset role;
set local role service_role;
select lives_ok('select public.verificaciones_para_borrar(1)', 'service_role lista');
select throws_ok('select public.mi_verificacion()', '42501', null, 'service_role no usa las de la persona');
reset role;

-- Subida.
select pg_temp.como(6601);
set local role authenticated;
select lives_ok($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.foto(6601, 1101))$$, 'sube a su carpeta');
select throws_like($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.foto(6602, 1102))$$,
  '%row-level security%', 'no sube a carpeta ajena');
select throws_like($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.foto(6603, 1103))$$,
  '%row-level security%', 'carpeta ajena sin celular: mismo error');
select throws_ok($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.uid(6601) || '/carnet.jpg')$$,
  '42501', null, 'solo uuid.jpg');
select is((select count(*)::int from storage.objects where bucket_id = 'verificaciones'), 0, 'ni su dueño la lee');
select set_config('storage.allow_delete_query', 'true', true);
update storage.objects set name = name where bucket_id = 'verificaciones';
delete from storage.objects where bucket_id = 'verificaciones';
reset role;
select is((select count(*)::int from storage.objects where bucket_id = 'verificaciones'), 1, 'no la borra');
select pg_temp.como(6603);
set local role authenticated;
select throws_like($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.foto(6603, 1104))$$,
  'No podés subir%', 'sin celular confirmado no sube');
reset role;
select pg_temp.suspender(6605);
select pg_temp.como(6605);
set local role authenticated;
select throws_ok($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.foto(6605, 1105))$$,
  '42501', null, 'suspendida no sube');
reset role;
select pg_temp.suspender(6605, false);
select pg_temp.como(6605);
set local role authenticated;
select lives_ok($$insert into storage.objects(bucket_id, name)
  select 'verificaciones', pg_temp.foto(6605, 1200 + f) from generate_series(1,30) f$$, 'hasta 30 por día');
select throws_like($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.foto(6605, 1231))$$,
  '%límite de fotos%', 'la 31 no entra');
reset role;

-- Estado inicial y trabas.
select is(pg_temp.mio(6601), '{"ok":true,"estado":"sin_pedir","motivo":null,"enviado_en":null,"decidido_en":null,"puede_enviar":true,"por_que_no":null}'::jsonb, 'sin pedir');
select is(pg_temp.mio(6603)->>'por_que_no', 'SIN_CELULAR', 'traba: celular');
select is(pg_temp.mio(6604)->>'por_que_no', 'FALTAN_DATOS', 'traba: apellido');
select pg_temp.suspender(6605);
select is(pg_temp.mio(6605)->>'por_que_no', 'CUENTA_RESTRINGIDA', 'traba: suspendida');
select is(pg_temp.enviar(6605, 1200), 'CUENTA_RESTRINGIDA', 'enviar suspendida');
select is(pg_temp.cancelar(6605), 'CUENTA_RESTRINGIDA', 'cancelar suspendida');
select pg_temp.suspender(6605, false);
select pg_temp.como(null);
select is(pg_temp.cod(public.mi_verificacion()), 'SIN_SESION', 'estado sin sesión');
select is(pg_temp.cod(public.enviar_verificacion('a','b','c')), 'SIN_SESION', 'enviar sin sesión');
select is(pg_temp.cod(public.cancelar_verificacion()), 'SIN_SESION', 'cancelar sin sesión');
select is(pg_temp.mandar(6603, 'a','b','c'), 'SIN_CELULAR', 'enviar sin celular');
select is(pg_temp.mandar(6604, 'a','b','c'), 'FALTAN_DATOS', 'enviar sin apellido');

-- Fotos inválidas.
select pg_temp.tres(6601, 1100);
select pg_temp.subir(pg_temp.foto(6601, 1109), '13 hours');
select pg_temp.tres(6602, 2100);
select is(pg_temp.mandar(6601, pg_temp.foto(6601,1101), pg_temp.foto(6601,1102), null), 'FOTO_INVALIDA', 'falta una');
select is(pg_temp.mandar(6601, pg_temp.foto(6601,1101), pg_temp.foto(6601,1101), pg_temp.foto(6601,1102)), 'FOTO_INVALIDA', 'repetida');
select is(pg_temp.mandar(6601, pg_temp.foto(6601,1101), pg_temp.foto(6601,1102), pg_temp.foto(6602,2101)), 'FOTO_INVALIDA', 'ajena');
select is(pg_temp.mandar(6601, pg_temp.foto(6601,1101), pg_temp.foto(6601,1102), pg_temp.foto(6601,1199)), 'FOTO_INVALIDA', 'sin subir');
select is(pg_temp.mandar(6601, pg_temp.foto(6601,1101), pg_temp.foto(6601,1102), pg_temp.foto(6601,1109)), 'FOTO_INVALIDA', 'subida hace 13 horas');

-- Envío.
select is(pg_temp.enviar(6601, 1100), 'en_revision', 'envía');
select is(pg_temp.enviar(6601, 1100), 'en_revision', 'repetir las mismas rutas no falla');
select is((select count(*)::int from moderacion.verificaciones where usuario_id = pg_temp.uid(6601)), 1, 'un solo pedido');
select is(pg_temp.enviar(6601, 1300), 'YA_EN_REVISION', 'otras fotos con uno en revisión');
select is(pg_temp.mio(6601)->>'puede_enviar', 'false', 'en revisión no puede enviar');
select ok(pg_temp.mio(6601)::text !~ '\.jpg', 'su estado no trae rutas');
select is(pg_temp.enviar(6602, 2100), 'en_revision', 'envía la segunda');
select throws_ok($$insert into moderacion.verificaciones(usuario_id, nombre, apellido, nombre_completo)
  values (pg_temp.uid(6601), 'a', 'b', 'a b')$$, '23505', null, 'índice: un solo pedido en revisión');
select pg_temp.como(6601);
set local role authenticated;
select throws_like($$insert into storage.objects(bucket_id, name) values ('verificaciones', pg_temp.foto(6601, 1101))$$,
  'No podés subir%', 'una ruta enviada no se vuelve a subir');
reset role;

-- Panel.
select is(pg_temp.cod(pg_temp.lista('en_revision', 6601)), 'NO_AUTORIZADO', 'solo administración lista');
select is(pg_temp.cod(pg_temp.lista('rechazada')), 'ESTADO_INVALIDO', 'solo pendientes o verificadas');
select is(jsonb_path_query_array(pg_temp.lista('en_revision'), '$.verificaciones[*].nombre'), '["Ana","Beto"]'::jsonb, 'la más vieja primero');
select results_eq($$select jsonb_object_keys(pg_temp.lista('en_revision')->'verificaciones'->0) order by 1$$,
  $$values ('apellido'), ('decidido_en'), ('enviado_en'), ('es_propia'), ('id'), ('nombre'), ('usuario'), ('usuario_id')$$,
  'sin rutas ni teléfono');

-- Abrir y leer.
select is(pg_temp.abrir(6601, 'anverso', 6602), 'NO_AUTORIZADO', 'solo administración abre');
select is(pg_temp.abrir(6699, 'anverso'), 'NO_ENCONTRADA', 'pedido inexistente');
select is(pg_temp.abrir(6601, 'otra'), 'FOTO_NO_DISPONIBLE', 'foto inexistente');
set local role authenticated;
select is(pg_temp.visibles(6606), 0, 'sin abrir, la administración no lee');
reset role;
select is(pg_temp.abrir(6601, 'anverso'), pg_temp.foto(6601, 1101), 'devuelve la ruta');
select results_eq($$select admin_id, vence_en - abierta_en from moderacion.verificacion_aperturas$$,
  $$values (pg_temp.uid(6606), interval '5 minutes')$$, 'queda registrada, 5 minutos');
set local role authenticated;
select is(pg_temp.visibles(6606), 1, 'lee la que abrió');
select is(pg_temp.visibles(6607), 0, 'otro administrador no');
select is(pg_temp.visibles(6601), 0, 'la persona no');
reset role;
update moderacion.verificacion_aperturas set vence_en = now() - interval '1 second';
set local role authenticated;
select is(pg_temp.visibles(6606), 0, 'vencida la apertura, no lee');
reset role;

-- Aprobar.
select is(pg_temp.aprobar(6601, '7654321', 6602), 'NO_AUTORIZADO', 'aprobar: solo administración');
select is(pg_temp.aprobar(6699, '7654321'), 'NO_ENCONTRADA', 'aprobar: inexistente');
select is(pg_temp.aprobar(6601, '7654321'), 'FALTA_ABRIR', 'con una sola abierta no');
select pg_temp.abrir_todas(6601);
select is(pg_temp.aprobar(6601, '7654321', 6607), 'FALTA_ABRIR', 'las tiene que abrir quien aprueba');
select is(pg_temp.aprobar(6601, '7654321', 6606, false), 'FALTA_CONFIRMAR', 'legible');
select is(pg_temp.aprobar(6601, '7654321', 6606, true, false), 'FALTA_CONFIRMAR', 'nombre');
select is(pg_temp.aprobar(6601, '7654321', 6606, true, true, null), 'FALTA_CONFIRMAR', 'selfie');
select is(pg_temp.aprobar(6601, null), 'CARNET_INVALIDO', 'sin carnet');
select is(pg_temp.aprobar(6601, '12'), 'CARNET_INVALIDO', 'carnet corto');
select is(pg_temp.aprobar(6601, 'X-7654321'), 'CARNET_INVALIDO', 'letra de adelante que no es de carnet');
savepoint extranjero;
select is(pg_temp.aprobar(6601, 'E-10654321'), 'verificada', 'carnet de extranjero');
rollback to savepoint extranjero;
select is(pg_temp.aprobar(6601, '7654321 LP'), 'verificada', 'aprueba');
select is(pg_temp.aprobar(6601, '7654321'), 'YA_DECIDIDA', 'ya decidida');
select is(pg_temp.rechazar(6601, 'x'), 'YA_DECIDIDA', 'no se rechaza lo aprobado');
select is(pg_temp.vivas(6601), 0, 'al aprobar se descartan las fotos');
select pg_temp.abrir_todas(6602);
update moderacion.verificacion_aperturas set vence_en = now() + interval '5 minutes';
set local role authenticated;
select is(pg_temp.visibles(6606), 3, 'descartadas no se leen aunque la apertura siga vigente');
reset role;
select results_eq($$select decidido_por, decidido_en is not null, huella ~ '^[0-9a-f]{64}$' from moderacion.verificaciones
    where id = pg_temp.ped(6601)$$, $$values (pg_temp.uid(6606), true, true)$$, 'queda quién, cuándo y la huella');
select results_eq($$select actor_id, accion, motivo from moderacion.eventos where objetivo_id = pg_temp.ped(6601)$$,
  $$values (pg_temp.uid(6606), 'verificacion_aprobada', 'Controles confirmados.')$$, 'evento');
select is((select count(*)::int from (
    select to_jsonb(v)::text t from moderacion.verificaciones v union all
    select to_jsonb(e)::text from moderacion.eventos e) x where t like '%7654321%'), 0, 'el número no se guarda');

select is(pg_temp.mio(6601)->>'estado', 'verificada', 've que está verificada');
select is(pg_temp.enviar(6601, 1300), 'YA_VERIFICADA', 'ya verificada');
select is(jsonb_path_query_array(pg_temp.lista('verificada'), '$.verificaciones[*].nombre'), '["Ana"]'::jsonb, 'lista de verificadas');

-- Lectura pública.
select results_eq($$select public.cuentas_verificadas(array[pg_temp.uid(6601), pg_temp.uid(6602), pg_temp.uid(6601)])$$,
  $$values (pg_temp.uid(6601))$$, 'solo las verificadas, sin repetir');
select is((select count(*)::int from public.cuentas_verificadas(
  array_fill(pg_temp.uid(6699), array[99]) || pg_temp.uid(6601))), 1, 'mira el id 100');
select is((select count(*)::int from public.cuentas_verificadas(
  array_fill(pg_temp.uid(6699), array[100]) || pg_temp.uid(6601))), 0, 'no mira el 101');
select is((select count(*)::int from public.cuentas_verificadas(null)), 0, 'sin ids');

-- Carnet repetido.
select is(pg_temp.aprobar(6602, '007.654-321 lp'), 'CARNET_EN_USO', 'el mismo carnet escrito distinto');
select throws_ok($$update moderacion.verificaciones set estado = 'verificada',
    huella = (select huella from moderacion.verificaciones where id = pg_temp.ped(6601)) where id = pg_temp.ped(6602)$$,
  '23505', null, 'índice: una sola huella activa');

-- Quitar libera la huella.
select is(pg_temp.quitar(6601, 'x', 6602), 'NO_AUTORIZADO', 'quitar: solo administración');
select is(pg_temp.quitar(6602, 'x'), 'NO_ENCONTRADA', 'quitar a quien no está verificada');
select is(pg_temp.quitar(6601, '  '), 'MOTIVO_INVALIDO', 'quitar sin motivo');
select is(pg_temp.quitar(6601, 'Reclamo recibido.'), 'quitada', 'quita');
select is(pg_temp.mio(6601)->>'motivo', 'Reclamo recibido.', 've el motivo');
select ok(not pg_temp.insignia(6601), 'sin insignia');
select is((select motivo from moderacion.eventos where accion = 'verificacion_quitada'), 'Verificación quitada.', 'evento sin el motivo');
select is(pg_temp.aprobar(6602, '7654321'), 'verificada', 'el carnet quedó libre');

-- Rechazo y límite de envíos.
select is(pg_temp.enviar(6601, 1300), 'en_revision', 'segundo envío');
select is(pg_temp.rechazar(6601, 'x', 6602), 'NO_AUTORIZADO', 'rechazar: solo administración');
select is(pg_temp.rechazar(6601, null), 'MOTIVO_INVALIDO', 'sin motivo');
select is(pg_temp.rechazar(6601, repeat('a', 501)), 'MOTIVO_INVALIDO', '501 caracteres');
select is(pg_temp.rechazar(6601, repeat('a', 500)), 'rechazada', '500 caracteres');
select is(pg_temp.vivas(6601), 0, 'al rechazar se descartan');
select is(char_length(pg_temp.mio(6601)->>'motivo'), 500, 've el motivo del rechazo');
select is((select motivo from moderacion.eventos where accion = 'verificacion_rechazada'), 'Pedido rechazado.', 'evento sin el motivo');
select is(pg_temp.enviar(6601, 1400), 'en_revision', 'tercer envío');
select is(pg_temp.mio(6601)->>'motivo', null, 'en revisión no muestra motivos viejos');

-- Cancelar.
select is(pg_temp.cancelar(6601), 'cancelada', 'cancela');
select is(pg_temp.vivas(6601), 0, 'al cancelar se descartan');
select is(pg_temp.cancelar(6601), 'cancelada', 'repetir no falla');
select is(pg_temp.cancelar(6602), 'NO_PENDIENTE', 'verificada no se cancela');
select is(pg_temp.enviar(6601, 1500), 'DEMASIADOS_ENVIOS', 'cuarto en 24 horas, cancelados incluidos');
select is(pg_temp.mio(6601)->>'por_que_no', 'DEMASIADOS_ENVIOS', 'y lo sabe');
select pg_temp.envejecer_envios(6601);
select is(pg_temp.enviar(6601, 1500), 'en_revision', 'pasadas 24 horas puede');

-- Cambio de nombre, por fuera de las funciones.
update public.usuarios set nombre = '  Ana ', ciudad = 'La Paz' where id = pg_temp.uid(6601);
select is(pg_temp.est(6601), 'en_revision', 'espacios y otros datos no cancelan');
update public.usuarios set nombre = 'Anita' where id = pg_temp.uid(6601);
select is(pg_temp.est(6601), 'cancelada', 'cambiar el nombre cancela el pedido');
select is(pg_temp.vivas(6601), 0, 'y descarta las fotos');
update public.usuarios set apellido = 'Rojas   ' where id = pg_temp.uid(6602);
select ok(pg_temp.insignia(6602), 'espacios no quitan la insignia');
select pg_temp.como(6602);
set local role authenticated;
update public.usuarios set apellido = 'Rojas Vda' where id = pg_temp.uid(6602);
reset role;
select ok(not pg_temp.insignia(6602), 'cambiar el apellido quita la insignia');
select results_eq($$select estado, huella from moderacion.verificaciones where id = pg_temp.ped(6602)$$,
  $$values ('cancelada', null::text)$$, 'y libera la huella');
select is(pg_temp.mio(6602)->>'puede_enviar', 'true', 'puede pedirla de nuevo');

-- Defensa: el nombre se revalida al aprobar aunque faltara el trigger.
select pg_temp.envejecer_envios(6601);
select pg_temp.enviar(6601, 1600);
select pg_temp.abrir_todas(6601);
alter table public.usuarios disable trigger verificacion_por_nombre;
update public.usuarios set nombre = 'Otra' where id = pg_temp.uid(6601);
alter table public.usuarios enable trigger verificacion_por_nombre;
select is(pg_temp.aprobar(6601, '1111111'), 'YA_DECIDIDA', 'nombre distinto al del envío');
select is(pg_temp.est(6601), 'cancelada', 'queda cancelado');

-- Suspensión.
select is(pg_temp.enviar(6608, 8100), 'en_revision', 'envía antes de la suspensión');
select pg_temp.abrir_todas(6608);
select pg_temp.suspender(6608);
select is(pg_temp.est(6608), 'cancelada', 'suspender cancela el pedido');
select is(pg_temp.vivas(6608), 0, 'y descarta las fotos');
select is(pg_temp.aprobar(6608, '2222222'), 'CUENTA_RESTRINGIDA', 'no se aprueba suspendida');
select pg_temp.suspender(6608, false);
select is(pg_temp.enviar(6608, 8200), 'en_revision', 'reactivada envía de nuevo');
select pg_temp.abrir_todas(6608);
select is(pg_temp.aprobar(6608, '2222222'), 'verificada', 'se aprueba');
select pg_temp.suspender(6608);
select ok(not pg_temp.insignia(6608), 'suspendida no muestra la insignia');
select pg_temp.suspender(6608, false);
select ok(pg_temp.insignia(6608), 'al reactivar vuelve');
select pg_temp.suspender(6607);
select is(pg_temp.quitar(6608, 'x', 6607), 'NO_AUTORIZADO', 'una administración suspendida no decide');
select is(pg_temp.cod(pg_temp.lista('verificada', 6607)), 'NO_AUTORIZADO', 'ni lista');
select pg_temp.suspender(6607, false);

-- Nadie revisa la propia.
select is(pg_temp.enviar(6606, 6100), 'en_revision', 'quien administra también pide');
select is(pg_temp.lista('en_revision')->'verificaciones'->0->>'es_propia', 'true', 'se marca como propia');
select is(pg_temp.abrir(6606, 'anverso'), 'ES_PROPIA', 'no abre la propia');
select is(pg_temp.aprobar(6606, '3333333'), 'ES_PROPIA', 'no aprueba la propia');
select is(pg_temp.rechazar(6606, 'x'), 'ES_PROPIA', 'no rechaza la propia');
update moderacion.administradores set niveles = '{pagos}' where usuario_id = pg_temp.uid(6607);
select is(pg_temp.abrir(6606, 'anverso', 6607), 'NO_AUTORIZADO', 'Pagos y soporte no revisa a alguien del equipo');
update moderacion.administradores set niveles = '{dueno}' where usuario_id = pg_temp.uid(6607);
select pg_temp.abrir_todas(6606, 6607);
select is(pg_temp.aprobar(6606, '3333333', 6607), 'verificada', 'el Dueño sí');
select is(pg_temp.quitar(6606, 'x'), 'ES_PROPIA', 'no quita la propia');

-- Borrado.
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'verificaciones' and name like pg_temp.uid(6605) || '/%';
select pg_temp.subir(pg_temp.foto(6605, 5901), '25 hours');
select pg_temp.subir(pg_temp.foto(6605, 5902), '23 hours');
select ok(pg_temp.foto(6605, 5901) = any(pg_temp.para_borrar()), 'sin usar de más de 24 horas');
select ok(not pg_temp.foto(6605, 5902) = any(pg_temp.para_borrar()), 'más nueva no');
select ok(pg_temp.foto(6601, 1101) = any(pg_temp.para_borrar()), 'descartada sí');
select is((select count(*)::int from moderacion.verificacion_fotos f join moderacion.verificaciones v on v.id = f.verificacion_id
    where v.estado <> 'en_revision' and f.descartada_en is null), 0, 'ningún pedido decidido conserva fotos');
select is((public.confirmar_verificaciones_borradas(pg_temp.para_borrar())->>'borradas')::int, 0, 'con el archivo presente no confirma');

select vault.create_secret('http://web.invalid/api/pagos/limpieza','pagos_limpieza_url');
select vault.create_secret('secreto-de-prueba-de-32-caracteres!!','pagos_limpieza_secret');
select ok(not exists (select 1 from public.fotos_qr_para_borrar(1)) and not exists (select 1 from public.evidencia_huerfana(1)),
  'no hay nada de pagos pendiente');
select moderacion.avisar_limpieza_pagos();
select is((select count(*)::int from net.http_request_queue), 1, 'avisa solo por las verificaciones');
delete from net.http_request_queue;

create temp table corrida as select pg_temp.para_borrar() as rutas;
delete from storage.objects where bucket_id = 'verificaciones' and name in (select unnest(rutas) from corrida);
select is(cardinality(pg_temp.para_borrar()), (select cardinality(rutas) - 1 from corrida),
  'borradas sin confirmar se vuelven a listar (la sin usar ya no)');
select is((public.confirmar_verificaciones_borradas(pg_temp.para_borrar())->>'borradas')::int,
  (select cardinality(rutas) - 1 from corrida), 'confirma');
select is(cardinality(pg_temp.para_borrar()), 0, 'nada pendiente');
select moderacion.avisar_limpieza_pagos();
select is((select count(*)::int from net.http_request_queue), 0, 'sin nada, no avisa');

select * from finish();
rollback;
