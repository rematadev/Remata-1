-- Topes contra el abuso (reservas abiertas y lives por día) y privacidad del chat.
begin;
select plan(27);

-- 3201 y 3204 venden, 3202 y 3203 compran, 3205 crea muchos lives.
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, now() from generate_series(3201,3205) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7100' || n, 'Usuario ' || n
  from generate_series(3201,3205) as n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
select ('00000000-0000-0000-0000-00000000' || n)::uuid,
       (case when n < 3215 then '00000000-0000-0000-0000-000000003201' else '00000000-0000-0000-0000-000000003204' end)::uuid,
       'otros','otros-otros','Producto ' || n,'buen_estado','borrador', 100
  from generate_series(3210,3216) as n;
insert into public.lives(id,vendedor_id,titulo,estado) values
  ('00000000-0000-0000-0000-000000003230','00000000-0000-0000-0000-000000003201','Live uno','en_vivo'),
  ('00000000-0000-0000-0000-000000003231','00000000-0000-0000-0000-000000003204','Live dos','en_vivo');
-- Ya se mostraron antes de los casos de reserva.
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en)
select ('00000000-0000-0000-0000-00000000' || (n + 30))::uuid,
       (case when n < 3215 then '00000000-0000-0000-0000-000000003230' else '00000000-0000-0000-0000-000000003231' end)::uuid,
       ('00000000-0000-0000-0000-00000000' || n)::uuid, 50,
       n - case when n < 3215 then 3209 else 3214 end, now()
  from generate_series(3210,3216) as n;

create function pg_temp.reservar(n int) returns jsonb language sql
as $$ select public.reservar_producto_live(('00000000-0000-0000-0000-00000000' || n)::uuid, 50) $$;
create function pg_temp.abierta(n int) returns uuid language sql
as $$ select id from public.live_reservas where live_producto_id = ('00000000-0000-0000-0000-00000000' || n)::uuid and estado = 'abierta' $$;

-- Tope de 3 reservas abiertas, contando todos los lives.
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003202"}';
select is(pg_temp.reservar(3240)->>'ok', 'true', 'primera');
select is(pg_temp.reservar(3241)->>'ok', 'true', 'segunda');
select is(pg_temp.reservar(3245)->>'ok', 'true', 'tercera, en otro live');
select is(pg_temp.reservar(3242),
  '{"ok":false,"codigo":"LIMITE_RESERVAS","error":"Ya tenés 3 reservas abiertas. Pagá o liberá alguna para reservar otro producto."}'::jsonb,
  'la cuarta se rechaza');
reset role;
select results_eq($$select p.estado::text, lp.estado::text from public.productos p join public.live_productos lp on lp.producto_id=p.id where p.id='00000000-0000-0000-0000-000000003212'$$,
  $$values ('borrador'::text,'disponible'::text)$$, 'el rechazo no reserva nada');
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003203"}';
select is(pg_temp.reservar(3246)->>'ok', 'true', 'el tope es por comprador');

set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003202"}';
select public.liberar_reserva(pg_temp.abierta(3240));
select is(pg_temp.reservar(3242)->>'ok', 'true', 'una liberada no cuenta');
select public.reportar_pago_reserva(pg_temp.abierta(3241));
select is(pg_temp.reservar(3243)->>'codigo', 'LIMITE_RESERVAS', 'avisar el pago no libera cupo');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003201"}';
select public.confirmar_pago_reserva(pg_temp.abierta(3241));
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003202"}';
select is(pg_temp.reservar(3243)->>'ok', 'true', 'una pagada no cuenta');
reset role;
update public.live_reservas set vence_en=clock_timestamp()-interval '1 second'
 where live_producto_id='00000000-0000-0000-0000-000000003242' and estado='abierta';
set local role authenticated;
select is(pg_temp.reservar(3244)->>'ok', 'true', 'una pasada de plazo no cuenta, aunque el cron no corrió');

-- Tope de 10 lives creados en 24 horas.
reset role;
insert into public.lives(vendedor_id,titulo,estado,created_at)
select '00000000-0000-0000-0000-000000003205','Viejo ' || n,'finalizado',
       now() - case when n = 10 then interval '25 hours' else interval '1 hour' end
  from generate_series(1,10) as n;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003205"}';
select is(public.crear_live('Décimo')->>'ok', 'true', 'el décimo del día entra; el de hace 25 horas no cuenta');
select public.finalizar_live((select id from public.lives where titulo='Décimo'));
select is(public.crear_live('Undécimo'),
  '{"ok":false,"codigo":"LIMITE_LIVES","error":"Ya creaste 10 lives en las últimas 24 horas. Probá más tarde."}'::jsonb,
  'el undécimo se rechaza');
select is((select count(*)::int from public.lives where vendedor_id='00000000-0000-0000-0000-000000003205'), 11, 'no se guarda');

-- Privacidad del chat.
reset role;
select has_column('public','live_mensajes','es_vendedor','es_vendedor existe');
select col_not_null('public','live_mensajes','es_vendedor','es_vendedor obligatorio');
select col_default_is('public','live_mensajes','es_vendedor','false','es_vendedor false por defecto');
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003203"}';
select ok((public.enviar_mensaje_live('00000000-0000-0000-0000-000000003230','hola')->>'mensaje_id') is not null, 'sigue devolviendo mensaje_id');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003201"}';
select public.enviar_mensaje_live('00000000-0000-0000-0000-000000003230','bienvenidos');
select throws_ok($$select usuario_id from public.live_mensajes$$, '42501', null, 'authenticated no lee usuario_id, ni el vendedor');
select throws_ok($$select * from public.live_mensajes$$, '42501', null, 'authenticated no lee la fila entera');
set local role anon;
set local request.jwt.claims='{}';
select throws_ok($$select usuario_id from public.live_mensajes$$, '42501', null, 'anon no lee usuario_id');
select throws_ok($$select id from public.live_mensajes where usuario_id='00000000-0000-0000-0000-000000003203'$$, '42501', null, 'anon no filtra por usuario_id');
select results_eq($$select texto, es_vendedor from public.live_mensajes where live_id='00000000-0000-0000-0000-000000003230' order by created_at$$,
  $$values ('hola'::text,false), ('bienvenidos'::text,true)$$, 'anon lee texto y si es del vendedor');
select lives_ok($$select id, live_id, autor_nombre, texto, es_vendedor, created_at from public.live_mensajes$$, 'columnas públicas');
-- Realtime arma cada fila con las columnas que has_column_privilege permite.
reset role;
select ok(not has_column_privilege('anon','public.live_mensajes','usuario_id','select'), 'Realtime: anon sin usuario_id');
select ok(not has_column_privilege('authenticated','public.live_mensajes','usuario_id','select'), 'Realtime: authenticated sin usuario_id');
create temporary table m as select id from public.live_mensajes where texto='hola';
grant select on m to authenticated, anon;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000003201"}';
select is(public.ocultar_mensaje_live((select id from m))->>'ok', 'true', 'el vendedor sigue ocultando');
set local role anon;
select is((select count(*)::int from public.live_mensajes where id=(select id from m)), 0, 'el oculto no se lee');

select * from finish();
rollback;
