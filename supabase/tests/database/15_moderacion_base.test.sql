begin;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000a01', 'moderacion-operador@test.local'),
  ('00000000-0000-0000-0000-000000000a02', 'moderacion-cliente@test.local');

set local role anon;
select throws_ok($$select public.es_admin_remata()$$, '42501', null, 'anonymous cannot use the admin RPC');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000a02","role":"authenticated"}', true);
select is(public.es_admin_remata(), false, 'a marketplace account is not an admin');
select throws_ok($$insert into moderacion.administradores (usuario_id)
  values ('00000000-0000-0000-0000-000000000a02')$$, '42501', null, 'a user cannot grant their account admin access');
select throws_ok($$select * from moderacion.eventos$$, '42501', null, 'a user cannot read the underlying audit storage');
reset role;
select is((select count(*)::integer from moderacion.administradores), 0, 'the rejected request changes no memberships');

insert into moderacion.administradores (usuario_id) values ('00000000-0000-0000-0000-000000000a01');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000a01","role":"authenticated"}', true);
select is(public.es_admin_remata(), true, 'a privately granted admin is recognized');
select throws_ok($$delete from moderacion.eventos$$, '42501', null, 'even an admin session cannot delete audit records directly');
select throws_ok($$delete from moderacion.cuentas$$, '42501', null, 'even an admin session cannot directly remove account restrictions');
reset role;

insert into moderacion.cuentas (usuario_id, estado) values ('00000000-0000-0000-0000-000000000a01', 'en_revision');
set local role authenticated;
select is(public.es_admin_remata(), false, 'the same admin claim loses authority immediately during review');
reset role;
select is((select count(*)::integer from moderacion.eventos), 0, 'denied direct access creates no audit entries');

select * from finish();
rollback;
