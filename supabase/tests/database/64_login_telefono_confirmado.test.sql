-- Con una sesión pendiente (solo contraseña) no se puede cambiar el celular confirmado desde Auth.
-- Las pruebas como supabase_auth_admin necesitan poder asumir ese rol (por ejemplo, conectando
-- como supabase_admin). Si no se puede, quedan marcadas como omitidas: no cuentan como aprobadas.
begin;
select plan(13);

insert into auth.users (id, phone, phone_confirmed_at) values
  (md5('tel-a')::uuid, '59179996201', now()),
  (md5('tel-b')::uuid, null, null),
  (md5('tel-c')::uuid, '59179996203', null);

select ok(exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass
  and tgname = 'proteger_telefono_confirmado' and tgenabled = 'O'), 'el trigger está activo en auth.users');
select ok(not (select prosecdef from pg_proc where oid = 'private.proteger_telefono_confirmado()'::regprocedure),
  'no es SECURITY DEFINER: ve el rol real');
select ok(not has_function_privilege('anon', 'private.proteger_telefono_confirmado()', 'execute')
  and not has_function_privilege('authenticated', 'private.proteger_telefono_confirmado()', 'execute')
  and not has_function_privilege('service_role', 'private.proteger_telefono_confirmado()', 'execute')
  and not has_function_privilege('supabase_auth_admin', 'private.proteger_telefono_confirmado()', 'execute'),
  'nadie ejecuta la función directamente');

select pg_has_role(current_user, 'supabase_auth_admin', 'member') as puede_ser_auth \gset
\if :puede_ser_auth
-- Solo para que ese rol pueda llamar a pgTAP; se deshace con la transacción.
grant usage on schema extensions to supabase_auth_admin;
set local role supabase_auth_admin;
select throws_ok($$update auth.users set phone = '59179996299' where id = md5('tel-a')::uuid$$,
  '42501', 'El celular confirmado no se puede cambiar.', 'Auth no cambia un celular confirmado');
select throws_ok($$update auth.users set phone = null where id = md5('tel-a')::uuid$$,
  '42501', 'El celular confirmado no se puede cambiar.', 'Auth tampoco lo quita');
select lives_ok($$update auth.users set phone = '59179996202' where id = md5('tel-b')::uuid$$, 'Auth pone el primer celular');
select lives_ok($$update auth.users set phone_confirmed_at = now() where id = md5('tel-b')::uuid$$, 'Auth lo confirma');
select lives_ok($$update auth.users set phone = '59179996298' where id = md5('tel-c')::uuid$$, 'Auth cambia uno sin confirmar');
select lives_ok($$update auth.users set encrypted_password = 'nueva', phone = phone where id = md5('tel-a')::uuid$$,
  'el cambio de contraseña sigue pasando');
select lives_ok($$update auth.users set phone = 'borrado-62', deleted_at = now() where id = md5('tel-b')::uuid$$,
  'el borrado lógico sigue pasando');
reset role;
\else
select skip('este rol no puede asumir supabase_auth_admin', 7);
\endif

-- Soporte cambia el celular desde SQL como postgres, y eso revoca desafíos y equipos.
insert into private.desafios_login (desafio_hash, usuario_id, recordar, mantener, debil, destino)
  values (repeat('6', 64), md5('tel-a')::uuid, false, false, false, '/perfil');
insert into private.equipos_login (equipo_hash, usuario_id) values (repeat('6', 64), md5('tel-a')::uuid);
select lives_ok($$update auth.users set phone = '59179996297' where id = md5('tel-a')::uuid$$, 'postgres puede cambiarlo');
select is((select count(*) from private.desafios_login where usuario_id = md5('tel-a')::uuid), 0::bigint, 'revoca desafíos');
select is((select count(*) from private.equipos_login where usuario_id = md5('tel-a')::uuid), 0::bigint, 'revoca equipos');

select * from finish();
rollback;
