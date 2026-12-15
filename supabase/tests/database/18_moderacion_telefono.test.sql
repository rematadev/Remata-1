begin;
select plan(5);

insert into auth.users (id, phone) values
  ('00000000-0000-0000-0000-0000000018a1', '59179991801');
insert into public.usuarios (id, telefono, nombre_completo, es_vendedor, nombre_usuario) values
  ('00000000-0000-0000-0000-0000000018a1', '79991801', 'Cuenta prueba', false, 'prueba_18');

set local role service_role;
select is(public.telefono_de_usuario(' PRUEBA_18 '), '59179991801', 'active account resolves');
select is(public.telefono_de_usuario('ausente_18'), null::text, 'unknown account is hidden');
reset role;

insert into moderacion.cuentas (usuario_id, estado) values
  ('00000000-0000-0000-0000-0000000018a1', 'en_revision');
set local role service_role;
select is(public.telefono_de_usuario('prueba_18'), null::text, 'account under review is hidden');
reset role;

update moderacion.cuentas set estado = 'baneada'
where usuario_id = '00000000-0000-0000-0000-0000000018a1';
set local role service_role;
select is(public.telefono_de_usuario('prueba_18'), null::text, 'banned account is hidden');
reset role;

delete from moderacion.cuentas where usuario_id = '00000000-0000-0000-0000-0000000018a1';
set local role service_role;
select is(public.telefono_de_usuario('prueba_18'), '59179991801', 'reactivated account resolves');
reset role;
select * from finish();
rollback;
