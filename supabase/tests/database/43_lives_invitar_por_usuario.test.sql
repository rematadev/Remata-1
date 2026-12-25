-- El vendedor invita por nombre de usuario y la persona entra sin enlace.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.invitar(l int, u text, c boolean default true) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'ok') from public.invitar_moderador_por_usuario_live(pg_temp.uid(l), u, c, false, false) x $$;
create function pg_temp.mias(clave text) returns int language sql
as $$ select jsonb_array_length(public.listar_mis_invitaciones_live()->clave) $$;

-- 4301 vendedor, 4302 y 4303 personas, 4304 suspendida, 4305 otro vendedor, 4306 sin celular verificado
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), case when n <> 4306 then now() end from generate_series(4301,4306) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre_usuario)
select pg_temp.uid(n), '7430' || n, 'Nombre Apellido' || n, 'prueba_' || n from generate_series(4301,4306) n;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(4304), 'baneada')
on conflict (usuario_id) do update set estado = excluded.estado;
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en,finalizado_en) values
  (pg_temp.uid(4330),pg_temp.uid(4301),'Live','preparando',null,null),
  (pg_temp.uid(4331),pg_temp.uid(4301),'Terminado','finalizado',now(),now()),
  (pg_temp.uid(4332),pg_temp.uid(4306),'Sin verificar','preparando',null,null);

select ok(not has_function_privilege('anon','public.invitar_moderador_por_usuario_live(uuid,text,boolean,boolean,boolean)','execute'),
  'sin sesión no hay permiso para invitar');

set local role authenticated;
select pg_temp.como(null);
select is(pg_temp.invitar(4330,'prueba_4302'),'SIN_SESION','sin sesión no invita');
select pg_temp.como(4305);
select is(pg_temp.invitar(4330,'prueba_4302'),'LIVE_NO_ENCONTRADO','otra persona no invita a este live');
select pg_temp.como(4306);
select is(pg_temp.invitar(4332,'prueba_4302'),'NO_VERIFICADO','sin celular verificado no invita');

select pg_temp.como(4301);
select is(pg_temp.invitar(4331,'prueba_4302'),'ESTADO_LIVE','no invita a un live terminado');
select is(pg_temp.invitar(4330,'no_existe_4399'),'USUARIO_NO_ENCONTRADO','avisa si el usuario no existe');
select is(pg_temp.invitar(4330,null),'USUARIO_NO_ENCONTRADO','sin nombre no encuentra a nadie');
select is(pg_temp.invitar(4330,'prueba_4304'),'USUARIO_NO_ENCONTRADO','una cuenta suspendida responde igual');
select is(pg_temp.invitar(4330,'prueba_4301'),'MODERADOR_ES_VENDEDOR','no se invita a sí mismo');
select is(pg_temp.invitar(4330,'prueba_4302',false),'PERMISOS_REQUERIDOS','pide al menos un permiso');
select is(pg_temp.invitar(4330,' @Prueba_4302 '),'true','acepta arroba, mayúsculas y espacios');
select is(pg_temp.invitar(4330,'prueba_4302'),'INVITACION_YA_PENDIENTE','no repite la invitación');
select is(pg_temp.invitar(4330,'prueba_4303'),'true','puede invitar a varias personas');

select pg_temp.como(4302);
select is(pg_temp.mias('invitaciones'),1,'le aparece sin enlace');
select is(pg_temp.mias('ayudando'),0,'todavía no ayuda');
select is(public.aceptar_invitacion_live(p_invitacion_id => (public.listar_mis_invitaciones_live()#>>'{invitaciones,0,invitacion_id}')::uuid)->>'ok',
  'true','acepta sin enlace');
select is(pg_temp.mias('invitaciones'),0,'la invitación ya no aparece');
select is(public.listar_mis_invitaciones_live()#>>'{ayudando,0,live_id}',pg_temp.uid(4330)::text,'y el live queda a mano para volver');

select pg_temp.como(4303);
select is(public.rechazar_invitacion_live((public.listar_mis_invitaciones_live()#>>'{invitaciones,0,invitacion_id}')::uuid)->>'ok','true','otra la rechaza');
select is(pg_temp.mias('ayudando'),0,'no ve los lives de los demás');

select pg_temp.como(4301);
select is(pg_temp.invitar(4330,'prueba_4302'),'MODERADOR_YA_ACTIVO','no invita a quien ya ayuda');
select is(pg_temp.invitar(4330,'prueba_4303'),'MODERADOR_RECHAZO','no insiste con quien rechazó');
select is(public.quitar_moderador_live(pg_temp.uid(4330),pg_temp.uid(4302))->>'ok','true','quita a la persona');
select pg_temp.como(4302);
select is(pg_temp.mias('ayudando'),0,'quien fue quitado deja de verlo');
select pg_temp.como(4301);
select is(pg_temp.invitar(4330,'prueba_4302'),'true','y se la puede volver a invitar');

reset role;
update public.lives set estado = 'finalizado', iniciado_en = now(), finalizado_en = now() where id = pg_temp.uid(4330);
set local role authenticated;
select pg_temp.como(4302);
select is(pg_temp.mias('invitaciones'),0,'al terminar el live no queda nada pendiente');

reset role;
select * from finish();
rollback;
