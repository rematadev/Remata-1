-- Chat del live: quién escribe, largo, límite de frecuencia y ocultar.
begin;
select plan(21);

insert into auth.users(id, phone_confirmed_at) values
  ('00000000-0000-0000-0000-000000002701', now()),
  ('00000000-0000-0000-0000-000000002702', now()),
  ('00000000-0000-0000-0000-000000002703', null),
  ('00000000-0000-0000-0000-000000002704', now()),
  ('00000000-0000-0000-0000-000000002705', now());
insert into public.usuarios(id, telefono, nombre_completo) values
  ('00000000-0000-0000-0000-000000002701','71002701','Vendedor Chat'),
  ('00000000-0000-0000-0000-000000002702','71002702','Espectadora Uno'),
  ('00000000-0000-0000-0000-000000002703','71002703','Sin Verificar'),
  ('00000000-0000-0000-0000-000000002704','71002704','Restringido Test'),
  ('00000000-0000-0000-0000-000000002705','71002705','Espectador Dos');
insert into moderacion.cuentas(usuario_id,estado) values ('00000000-0000-0000-0000-000000002704','baneada');
insert into public.lives(id,vendedor_id,titulo,estado) values
  ('00000000-0000-0000-0000-000000002710','00000000-0000-0000-0000-000000002701','Live chat','preparando');

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002702"}';
select is(public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710','hola')->>'codigo', 'LIVE_NO_ACTIVO', 'fuera del aire no');
reset role;
update public.lives set estado='en_vivo' where id='00000000-0000-0000-0000-000000002710';

set local role anon;
set local request.jwt.claims='{}';
select throws_ok($$select public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710','hola')$$, '42501', null, 'anon no escribe');

set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002703"}';
select is(public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710','hola')->>'codigo', 'NO_VERIFICADO', 'sin verificar no');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002704"}';
select is(public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710','hola')->>'codigo', 'CUENTA_RESTRINGIDA', 'restringido no');

set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002702"}';
select is(public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710', E' \n\t ')->>'codigo', 'MENSAJE_INVALIDO', 'solo espacios no');
select is(public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710', repeat('a',201))->>'codigo', 'MENSAJE_INVALIDO', '201 no');
select is(public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710', '  ' || repeat('a',200) || E'\n')->>'ok', 'true', '200 tras recortar sí');
select is(public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710', E'\n hola ')->>'ok', 'true', 'mensaje corto');
select results_eq($$select texto, autor_nombre from public.live_mensajes where char_length(texto) < 10$$,
  $$values ('hola'::text, 'Espectadora U.'::text)$$, 'guarda recortado y con nombre corto');
select throws_ok($$insert into public.live_mensajes(live_id,usuario_id,autor_nombre,texto) values ('00000000-0000-0000-0000-000000002710','00000000-0000-0000-0000-000000002702','x','y')$$, '42501', null, 'sin insert directo');

select public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710','tres');
select public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710','cuatro');
select public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710','cinco');
select is(public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710','seis')->>'codigo', 'LIMITE_MENSAJES', 'sexto en 10 segundos rechazado');
select is((select count(*)::int from public.live_mensajes), 5, 'el rechazado no se guarda');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002705"}';
select is(public.enviar_mensaje_live('00000000-0000-0000-0000-000000002710','yo sí')->>'ok', 'true', 'el límite es por usuario');

reset role;
create temporary table m as select id from public.live_mensajes where texto='hola';
grant select on m to authenticated, anon;
set local role authenticated;
select is(public.ocultar_mensaje_live((select id from m))->>'codigo', 'MENSAJE_NO_ENCONTRADO', 'solo el vendedor oculta');
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000002701"}';
select is(public.ocultar_mensaje_live((select id from m))->>'ok', 'true', 'vendedor oculta');
select is(public.ocultar_mensaje_live((select id from m))->>'ok', 'true', 'ocultar es idempotente');
select is((select mensajes_ocultos from public.lives), array(select id from m), 'el live avisa qué se ocultó');

set local role anon;
set local request.jwt.claims='{}';
select is((select count(*)::int from public.live_mensajes), 5, 'lectura pública de los visibles');
select is((select count(*)::int from public.live_mensajes where id=(select id from m)), 0, 'el oculto no se lee');
reset role;
select is((select count(*)::int from public.live_mensajes), 6, 'el oculto se conserva');
select is((select count(*)::int from pg_publication_tables where pubname='supabase_realtime' and tablename='live_mensajes'), 1, 'chat en realtime');

select * from finish();
rollback;
