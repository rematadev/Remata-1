-- L3 (seguridad-login T1): usuarios.debe_cambiar_contrasena marca cuentas que
-- entraron con una contraseña que no cumple la regla. El cliente no la puede
-- cambiar directo; solo service_role o marcar_contrasena_actualizada() (que la
-- limpia para p_usuario_id y solo la ejecuta service_role).
begin;
select plan(20);

insert into auth.users (id, email, phone) values
  ('00000000-0000-0000-0000-0000000010a1', 'c1-contrasena@test.local', '59179991001'),
  ('00000000-0000-0000-0000-0000000010a2', 'c2-contrasena@test.local', '59179991002');

insert into public.usuarios (id, telefono, nombre_completo, es_vendedor, nombre_usuario) values
  ('00000000-0000-0000-0000-0000000010a1', '76660001', 'Contrasena Uno', false, 'contra_uno'),
  ('00000000-0000-0000-0000-0000000010a2', '76660002', 'Contrasena Dos', false, 'contra_dos');

select col_type_is('public', 'usuarios', 'debe_cambiar_contrasena', 'boolean', 'the flag is a boolean');
select col_not_null('public', 'usuarios', 'debe_cambiar_contrasena', 'the flag is not null');
select col_default_is('public', 'usuarios', 'debe_cambiar_contrasena', 'false', 'the flag defaults to false');
select is((select debe_cambiar_contrasena from public.usuarios where id = '00000000-0000-0000-0000-0000000010a1'), false, 'existing rows start unflagged');

-- service_role (login action) sets it.
set local role service_role;
select lives_ok(
  $$update public.usuarios set debe_cambiar_contrasena = true where id in ('00000000-0000-0000-0000-0000000010a1', '00000000-0000-0000-0000-0000000010a2')$$,
  'service_role can set the flag'
);
reset role;
select is((select debe_cambiar_contrasena from public.usuarios where id = '00000000-0000-0000-0000-0000000010a1'), true, 'the flag is stored');

-- The user cannot clear it (or set it) directly.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000010a1","role":"authenticated"}', true);
select throws_ok(
  $$update public.usuarios set debe_cambiar_contrasena = false where id = '00000000-0000-0000-0000-0000000010a1'$$,
  '42501', 'debe_cambiar_contrasena solo se cambia al actualizar la contraseña.',
  'a direct update cannot clear the flag'
);
select throws_ok(
  $$insert into public.usuarios (id, telefono, nombre_completo, es_vendedor)
    values ('00000000-0000-0000-0000-0000000010a1', '76660001', 'Contrasena Uno', false)
    on conflict (id) do update set debe_cambiar_contrasena = false$$,
  '42501', 'debe_cambiar_contrasena solo se cambia al actualizar la contraseña.',
  'an upsert cannot clear the flag'
);
select lives_ok(
  $$update public.usuarios set nombre_completo = 'Contrasena Uno Bis' where id = '00000000-0000-0000-0000-0000000010a1'$$,
  'other columns stay editable while flagged'
);
reset role;
select is((select debe_cambiar_contrasena from public.usuarios where id = '00000000-0000-0000-0000-0000000010a1'), true, 'rejected changes leave the flag set');

-- marcar_contrasena_actualizada(p_usuario_id) clears it only for the given user.
set local role service_role;
select lives_ok($$select public.marcar_contrasena_actualizada('00000000-0000-0000-0000-0000000010a1')$$, 'service_role can clear the flag through the function');
reset role;
select is((select debe_cambiar_contrasena from public.usuarios where id = '00000000-0000-0000-0000-0000000010a1'), false, 'the function cleared the caller flag');
select is((select debe_cambiar_contrasena from public.usuarios where id = '00000000-0000-0000-0000-0000000010a2'), true, 'the function does not touch other users');

-- Only service_role: a user cannot call it to skip the forced change.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000010a2","role":"authenticated"}', true);
select throws_ok(
  $$select public.marcar_contrasena_actualizada('00000000-0000-0000-0000-0000000010a2')$$,
  '42501', null,
  'authenticated cannot call marcar_contrasena_actualizada'
);
reset role;
select is((select debe_cambiar_contrasena from public.usuarios where id = '00000000-0000-0000-0000-0000000010a2'), true, 'the rejected call leaves the flag set');
select hasnt_function('public', 'marcar_contrasena_actualizada', array[]::text[], 'the 0-arg auth.uid() version is gone');
select is(has_function_privilege('anon', 'public.marcar_contrasena_actualizada(uuid)', 'execute'), false, 'anon cannot execute marcar_contrasena_actualizada');
select is(has_function_privilege('authenticated', 'public.marcar_contrasena_actualizada(uuid)', 'execute'), false, 'authenticated cannot execute marcar_contrasena_actualizada');
select is(has_function_privilege('service_role', 'public.marcar_contrasena_actualizada(uuid)', 'execute'), true, 'service_role can execute marcar_contrasena_actualizada');
select is(
  (select prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = 'public.marcar_contrasena_actualizada(uuid)'::regprocedure),
  true,
  'marcar_contrasena_actualizada is SECURITY DEFINER with an empty search_path'
);

select * from finish();
rollback;
