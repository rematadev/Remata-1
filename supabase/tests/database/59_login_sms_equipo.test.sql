-- T3 (S2, S3, S6): los hashes simulan identificadores aleatorios del servidor.
begin;
select no_plan();

insert into auth.users (id, phone, deleted_at) values
  ('00000000-0000-0000-0000-0000000059a1', '59179995901', null),
  ('00000000-0000-0000-0000-0000000059a2', '59179995902', null),
  ('00000000-0000-0000-0000-0000000059a3', '59179995903', null),
  ('00000000-0000-0000-0000-0000000059a4', '59179995904', now()),
  ('00000000-0000-0000-0000-0000000059a5', null, null),
  ('00000000-0000-0000-0000-0000000059a6', '59179995906', null);
update auth.users set encrypted_password = 'fixture' where id = '00000000-0000-0000-0000-0000000059a1';
insert into public.usuarios (id, telefono, nombre_completo, nombre_usuario, es_vendedor) values
  ('00000000-0000-0000-0000-0000000059a1', '71115901', 'Prueba Uno', 'login59a', false),
  ('00000000-0000-0000-0000-0000000059a2', '71115902', 'Prueba Dos', 'login59b', false),
  ('00000000-0000-0000-0000-0000000059a3', '71115903', 'Prueba Legacy', null, false),
  ('00000000-0000-0000-0000-0000000059a4', '71115904', 'Prueba Borrada', 'login59d', false),
  ('00000000-0000-0000-0000-0000000059a5', '71115905', 'Prueba Sin Fono', 'login59e', false);
insert into auth.sessions (id, user_id) values
  ('00000000-0000-0000-0000-0000000059b1', '00000000-0000-0000-0000-0000000059a1'),
  ('00000000-0000-0000-0000-0000000059b2', '00000000-0000-0000-0000-0000000059a1'),
  ('00000000-0000-0000-0000-0000000059b3', '00000000-0000-0000-0000-0000000059a3'),
  ('00000000-0000-0000-0000-0000000059b4', '00000000-0000-0000-0000-0000000059a3'),
  ('00000000-0000-0000-0000-0000000059b5', '00000000-0000-0000-0000-0000000059a6');

-- ACL efectiva (incluye privilegios heredados) y ninguna concesión a PUBLIC.
select ok(bool_and(has_function_privilege('service_role', f, 'EXECUTE')
  and not has_function_privilege('anon', f, 'EXECUTE')
  and not has_function_privilege('authenticated', f, 'EXECUTE')
  and not has_function_privilege('supabase_auth_admin', f, 'EXECUTE')),
  'los RPC de Remata son exclusivos de service_role')
from unnest(array[
  'public.iniciar_desafio_login(uuid,text,text,boolean,boolean,boolean,text)',
  'public.consultar_desafio_login(text)', 'public.consumir_desafio_login(text,uuid,text)',
  'public.aprobar_sesion_login(uuid,uuid)', 'public.cuenta_habilitada_recuperacion(uuid)',
  'public.necesita_alta_sms(text)'
]) f;
select ok(has_function_privilege('supabase_auth_admin', 'public.login_access_token_hook(jsonb)', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.login_access_token_hook(jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.login_access_token_hook(jsonb)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.login_access_token_hook(jsonb)', 'EXECUTE'),
  'solo Supabase Auth puede ejecutar el hook');
select is((select count(*) from pg_catalog.pg_roles where rolname = 'remata_pendiente'), 0::bigint,
  'el rol de cuarentena no existe');

set local role service_role;
select is(public.necesita_alta_sms('59179995901'), false, 'cuenta con acceso no solicita alta por SMS');
select is(public.necesita_alta_sms('59179995903'), true, 'cuenta sin usuario puede completar el alta');
select is(public.necesita_alta_sms('59179995999'), false, 'un número sin cuenta no solicita alta');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('A',64), '', true, false, false, '/perfil'), 'rechazado', 'hash mayúsculo rechazado');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('a',63), '', true, false, false, '/perfil'), 'rechazado', 'hash corto rechazado');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('a',65), '', true, false, false, '/perfil'), 'rechazado', 'hash largo rechazado');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('a',64), 'invalido', true, false, false, '/perfil'), 'rechazado', 'equipo inválido rechazado');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('a',64), null, true, false, false, '/perfil'), 'rechazado', 'equipo ausente se representa con texto vacío, no null');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a3', repeat('a',64), '', true, false, false, '/perfil'), 'rechazado', 'perfil sin nombre de usuario');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a4', repeat('a',64), '', true, false, false, '/perfil'), 'rechazado', 'cuenta eliminada');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a5', repeat('a',64), '', true, false, false, '/perfil'), 'rechazado', 'cuenta sin teléfono en auth');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a6', repeat('a',64), '', true, false, false, '/perfil'), 'rechazado', 'cuenta sin perfil');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059ff', repeat('a',64), '', true, false, false, '/perfil'), 'rechazado', 'cuenta inexistente');
select is_empty($$select * from public.consultar_desafio_login(repeat('a',64))$$, 'ningún rechazo dejó desafío');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('a',64), '', true, false, false, '/perfil'), 'sms', 'equipo nuevo exige SMS');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a2', repeat('a',64), '', false, true, true, '/vender'), 'rechazado', 'no se reemplaza un desafío existente');
select results_eq($$select * from public.consultar_desafio_login(repeat('a',64))$$,
  $$values ('00000000-0000-0000-0000-0000000059a1'::uuid, '59179995901'::text)$$,
  'la consulta devuelve la cuenta y el teléfono de Auth sin +');
select is_empty($$select * from public.consumir_desafio_login(repeat('a',64), '00000000-0000-0000-0000-0000000059a2', repeat('f',64))$$, 'otra cuenta no puede consumirlo');
select is_empty($$select * from public.consumir_desafio_login(repeat('a',64), '00000000-0000-0000-0000-0000000059a1', repeat('F',64))$$, 'hash de equipo malformado no consume');
select is((select count(*) from public.consultar_desafio_login(repeat('a',64))), 1::bigint, 'intento 2 permitido');
select is((select count(*) from public.consultar_desafio_login(repeat('a',64))), 1::bigint, 'intento 3 permitido');
select is((select count(*) from public.consultar_desafio_login(repeat('a',64))), 1::bigint, 'intento 4 permitido');
select is((select count(*) from public.consultar_desafio_login(repeat('a',64))), 1::bigint, 'intento 5 permitido');
select is_empty($$select * from public.consultar_desafio_login(repeat('a',64))$$, 'intento 6 rechazado');
select results_eq($$select * from public.consumir_desafio_login(repeat('a',64), '00000000-0000-0000-0000-0000000059a1', repeat('f',64))$$,
  $$values (true, false, false, '/perfil'::text)$$, 'quinto intento todavía puede completar: guarda el equipo y devuelve las preferencias originales');
select is_empty($$select * from public.consumir_desafio_login(repeat('a',64), '00000000-0000-0000-0000-0000000059a1', repeat('e',64))$$, 'no se puede consumir dos veces');
select is_empty($$select * from public.consultar_desafio_login(repeat('a',64))$$, 'ya no se puede consultar');
reset role;

-- El propietario simula el paso del tiempo sin esperar ni cambiar el reloj.
select is((select count(*) from private.equipos_login where equipo_hash = repeat('f',64)
  and vence_en = creado_en + interval '30 days'), 1::bigint, 'duración inicial exacta: 30 días');
update private.equipos_login set creado_en = creado_en - interval '29 days', vence_en = vence_en - interval '29 days'
where equipo_hash = repeat('f',64);
set local role service_role;
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('b',64), repeat('f',64), false, true, false, '/vender'), 'confiable', 'equipo vigente de la misma cuenta omite SMS');
select is_empty($$select * from public.consultar_desafio_login(repeat('b',64))$$, 'equipo confiable no crea otro desafío');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a2', repeat('b',64), repeat('f',64), true, true, false, '/vender'), 'sms', 'equipo no transferible entre cuentas');
select results_eq($$select * from public.consumir_desafio_login(repeat('b',64), '00000000-0000-0000-0000-0000000059a2', repeat('f',64))$$,
  $$values (false, true, false, '/vender'::text)$$, 'un hash ya inscrito no puede reutilizarse; mantener sesión es independiente');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('c',64), '', true, true, true, '/perfil'), 'sms', 'desafío para contraseña débil');
select results_eq($$select * from public.consumir_desafio_login(repeat('c',64), '00000000-0000-0000-0000-0000000059a1', repeat('e',64))$$,
  $$values (false, true, true, '/perfil'::text)$$, 'contraseña débil no inscribe el equipo');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('d',64), repeat('e',64), false, true, false, '/perfil'), 'sms', 'se exige SMS después de rechazar el recuerdo');
select results_eq($$select * from public.consumir_desafio_login(repeat('d',64), '00000000-0000-0000-0000-0000000059a1', repeat('e',64))$$,
  $$values (false, true, false, '/perfil'::text)$$, 'no inscribe sin consentimiento');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('0',64), repeat('e',64), false, false, false, '/subastas'), 'sms', 'sin consentimiento previo se exige SMS');
reset role;
select is((select count(*) from private.equipos_login where equipo_hash = repeat('f',64)
  and creado_en <= now() - interval '28 days' and vence_en < now() + interval '2 days'), 1::bigint, 'usar un equipo no renueva su vigencia');
select is((select count(*) from private.desafios_login where desafio_hash = repeat('0',64)
  and vence_en = creado_en + interval '5 minutes'), 1::bigint, 'duración inicial exacta: 5 minutos');
update private.equipos_login set creado_en = now() - interval '30 days', vence_en = now() where equipo_hash = repeat('f',64);
update private.desafios_login set creado_en = now() - interval '5 minutes', vence_en = now() where desafio_hash = repeat('0',64);
set local role service_role;
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('1',64), repeat('f',64), true, true, false, '/perfil'), 'sms', 'equipo vencido exige SMS');
select is_empty($$select * from public.consultar_desafio_login(repeat('0',64))$$, 'desafío vencido no se consulta');
select is_empty($$select * from public.consumir_desafio_login(repeat('0',64), '00000000-0000-0000-0000-0000000059a1', repeat('d',64))$$, 'desafío vencido no se consume');
select results_eq($$select recordar from public.consumir_desafio_login(repeat('1',64), '00000000-0000-0000-0000-0000000059a1', repeat('d',64))$$,
  $$values (true)$$, 'un segundo desafío permite inscribir un hash nuevo');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('2',64), '', true, true, false, '/perfil'), 'sms', 'otro desafío aún vigente');
reset role;
select private.purgar_login_sms_equipo();
select is((select count(*) from private.desafios_login where desafio_hash = repeat('0',64)), 0::bigint, 'purga elimina desafíos vencidos');
select is((select count(*) from private.equipos_login where equipo_hash = repeat('f',64)), 0::bigint, 'purga elimina equipos vencidos');
update auth.users set encrypted_password = 'fixture-cambio' where id = '00000000-0000-0000-0000-0000000059a1';
set local role service_role;
select is_empty($$select * from public.consultar_desafio_login(repeat('2',64))$$, 'el cambio de contraseña revoca desafíos');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('3',64), repeat('d',64), true, false, false, '/perfil'), 'sms', 'el cambio de contraseña revoca equipos');
select results_eq($$select recordar from public.consumir_desafio_login(repeat('3',64), '00000000-0000-0000-0000-0000000059a1', repeat('b',64))$$,
  $$values (true)$$, 'se puede inscribir un equipo después de cambiar contraseña');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('4',64), '', true, false, false, '/perfil'), 'sms', 'desafío asociado al teléfono anterior');
reset role;
update auth.users set phone = '59179995801' where id = '00000000-0000-0000-0000-0000000059a1';
set local role service_role;
select is_empty($$select * from public.consumir_desafio_login(repeat('4',64), '00000000-0000-0000-0000-0000000059a1', repeat('a',64))$$, 'el cambio de teléfono revoca desafíos');
select is(public.iniciar_desafio_login('00000000-0000-0000-0000-0000000059a1', repeat('5',64), repeat('b',64), false, false, false, '/perfil'), 'sms', 'el cambio de teléfono revoca equipos');
select results_eq($$select telefono from public.consultar_desafio_login(repeat('5',64))$$,
  $$values ('59179995801'::text)$$, 'solo se usa el teléfono nuevo');
select throws_ok($$select * from private.desafios_login$$, '42501', null, 'ni service_role accede directamente a los desafíos');
select throws_ok($$select * from private.equipos_login$$, '42501', null, 'ni service_role accede directamente a los equipos');
select throws_ok($$select * from private.sesiones_login_aprobadas$$, '42501', null, 'ni service_role accede directamente al registro de sesiones');
select is(public.aprobar_sesion_login('00000000-0000-0000-0000-0000000059a2', '00000000-0000-0000-0000-0000000059b1'), false, 'no se aprueba una sesión de otra cuenta');
select is(public.aprobar_sesion_login('00000000-0000-0000-0000-0000000059a1', '00000000-0000-0000-0000-0000000059ff'), false, 'no se aprueba una sesión inexistente');
reset role;

-- postgres de Supabase no puede asumir supabase_auth_admin. Verificar sus permisos
-- efectivos por separado y ejecutar la lógica SECURITY DEFINER como propietario.
select ok(has_schema_privilege('supabase_auth_admin', 'public', 'usage')
  and has_function_privilege('supabase_auth_admin', 'public.login_access_token_hook(jsonb)', 'execute')
  and (select prosecdef from pg_proc where oid = 'public.login_access_token_hook(jsonb)'::regprocedure),
  'Auth puede invocar el hook con privilegios del propietario');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a1","authentication_method":"password","claims":{"session_id":"00000000-0000-0000-0000-0000000059b1","role":"authenticated","aud":"authenticated"}}'),
  '{"claims":{"session_id":"00000000-0000-0000-0000-0000000059b1","role":"remata_pendiente","aud":"authenticated"}}'::jsonb, 'contraseña sola no da acceso y no altera otros claims');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a1","authentication_method":"token_refresh","claims":{"role":"authenticated"}}') #>> '{claims,role}', 'remata_pendiente', 'renovación sin session_id no da acceso');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a1","authentication_method":"token_refresh","claims":{"session_id":"no-uuid","role":"authenticated"}}') #>> '{claims,role}', 'remata_pendiente', 'session_id inválido falla cerrado');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a1","authentication_method":"otp","claims":{"session_id":"00000000-0000-0000-0000-0000000059b2","role":"authenticated"}}') #>> '{claims,role}', 'remata_pendiente', 'cuenta con nombre no gana acceso solo por OTP');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a3","authentication_method":"password","claims":{"session_id":"00000000-0000-0000-0000-0000000059b3","role":"authenticated"}}') #>> '{claims,role}', 'remata_pendiente', 'legacy sin OTP queda en cuarentena');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a3","authentication_method":"signup","claims":{"session_id":"00000000-0000-0000-0000-0000000059b1","role":"authenticated"}}') #>> '{claims,role}', 'remata_pendiente', 'el alta no aprueba una sesión ajena');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a3","authentication_method":"otp","claims":{"session_id":"00000000-0000-0000-0000-0000000059b3","role":"authenticated"}}') #>> '{claims,role}', 'remata_alta', 'OTP de alta no concede privilegios de aplicación');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a6","authentication_method":"signup","claims":{"session_id":"00000000-0000-0000-0000-0000000059b5","role":"authenticated"}}') #>> '{claims,role}', 'remata_alta', 'sin perfil solo puede completar el alta');
reset role;

set local role service_role;
select is(public.aprobar_sesion_login('00000000-0000-0000-0000-0000000059a1', '00000000-0000-0000-0000-0000000059b1'), true, 'servidor aprueba la sesión exacta');
select is(public.aprobar_sesion_login('00000000-0000-0000-0000-0000000059a1', '00000000-0000-0000-0000-0000000059b1'), true, 'aprobación idempotente');
reset role;
set local role service_role;
select is(public.aprobar_sesion_login('00000000-0000-0000-0000-0000000059a3','00000000-0000-0000-0000-0000000059b3'), false, 'sin usuario no se aprueba una sesión de alta');
reset role;
update public.usuarios set nombre_usuario = 'login59c' where id = '00000000-0000-0000-0000-0000000059a3';
-- postgres de Supabase no puede asumir supabase_auth_admin. Verificar sus permisos
-- efectivos por separado y ejecutar la lógica SECURITY DEFINER como propietario.
select ok(has_schema_privilege('supabase_auth_admin', 'public', 'usage')
  and has_function_privilege('supabase_auth_admin', 'public.login_access_token_hook(jsonb)', 'execute')
  and (select prosecdef from pg_proc where oid = 'public.login_access_token_hook(jsonb)'::regprocedure),
  'Auth puede invocar el hook con privilegios del propietario');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a1","authentication_method":"token_refresh","claims":{"session_id":"00000000-0000-0000-0000-0000000059b1","role":"authenticated","aud":"authenticated"}}'),
  '{"claims":{"session_id":"00000000-0000-0000-0000-0000000059b1","role":"authenticated","aud":"authenticated"}}'::jsonb, 'renovación aprobada conserva todos los claims');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a1","authentication_method":"token_refresh","claims":{"session_id":"00000000-0000-0000-0000-0000000059b2","role":"authenticated"}}') #>> '{claims,role}', 'remata_pendiente', 'otra sesión de la misma cuenta sigue en cuarentena');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a3","authentication_method":"token_refresh","claims":{"session_id":"00000000-0000-0000-0000-0000000059b3","role":"authenticated"}}') #>> '{claims,role}', 'remata_pendiente', 'elegir usuario no basta para renovar con acceso');
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a3","authentication_method":"token_refresh","claims":{"session_id":"00000000-0000-0000-0000-0000000059b4","role":"authenticated"}}') #>> '{claims,role}', 'remata_pendiente', 'una renovación legacy nunca autoaprueba');
reset role;
set local role service_role;
select is(public.aprobar_sesion_login('00000000-0000-0000-0000-0000000059a3','00000000-0000-0000-0000-0000000059b3'), false, 'sin contraseña no se aprueba el alta');
reset role;
update auth.users set encrypted_password = 'nueva' where id = '00000000-0000-0000-0000-0000000059a3';
set local role service_role;
select is(public.aprobar_sesion_login('00000000-0000-0000-0000-0000000059a3','00000000-0000-0000-0000-0000000059b3'), true, 'los dos datos habilitan la aprobación explícita del servidor');
reset role;
select is(public.login_access_token_hook('{"user_id":"00000000-0000-0000-0000-0000000059a3","authentication_method":"token_refresh","claims":{"session_id":"00000000-0000-0000-0000-0000000059b3","role":"authenticated"}}') #>> '{claims,role}', 'authenticated', 'alta completa y aprobada puede renovar');
select is((select count(*) from pg_roles where rolname = 'remata_alta'), 0::bigint, 'el alta no tiene permisos PostgreSQL');
delete from auth.sessions where id = '00000000-0000-0000-0000-0000000059b1';
select is((select count(*) from private.sesiones_login_aprobadas where sesion_id = '00000000-0000-0000-0000-0000000059b1'), 0::bigint, 'borrar sesión en Auth elimina su aprobación');

select * from finish();
rollback;
