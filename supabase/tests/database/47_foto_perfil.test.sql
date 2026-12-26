-- Foto de perfil: cada quien usa y borra solo la suya, y el chat la muestra sin revelar la cuenta.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.subir(foto int, duenio int) returns void language sql
as $$ insert into storage.objects(bucket_id, name, owner_id) values ('fotos-perfil', pg_temp.uid(foto) || '.jpg', pg_temp.uid(duenio)::text) $$;

-- 4701 vendedor, 4702 otra persona, 4703 suspendida, 4704 sin celular verificado
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), case when n < 4704 then now() end from generate_series(4701,4704) n;
insert into public.usuarios(id, telefono, nombre_completo) select pg_temp.uid(n), '7470' || n, 'Nombre Apellido' from generate_series(4701,4704) n;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(4703), 'en_revision');
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values (pg_temp.uid(4730),pg_temp.uid(4701),'Live','en_vivo',now());

select is((select public::text || file_size_limit || allowed_mime_types::text from storage.buckets where id='fotos-perfil'),
  'true1048576{image/jpeg}','bucket público, 1 MB, solo JPG');

set local role authenticated;
select pg_temp.como(4701);
select lives_ok('select pg_temp.subir(4751,4701)','sube la suya');
select throws_ok('select pg_temp.subir(4752,4702)','42501',null,'no sube a nombre de otra persona');
select throws_ok(format('insert into storage.objects(bucket_id,name,owner_id) values (%L,%L,%L)','fotos-perfil',pg_temp.uid(4701)||'/a.jpg',pg_temp.uid(4701)),
  '42501',null,'la ruta no puede llevar otra cosa');
select pg_temp.como(4703);
select throws_ok('select pg_temp.subir(4753,4703)','42501',null,'una cuenta suspendida no sube');
select pg_temp.como(4704);
select throws_ok('select pg_temp.subir(4754,4704)','42501',null,'sin celular verificado no sube');

select pg_temp.como(4702);
select throws_ok(format('update public.usuarios set foto_perfil=%L where id=%L',pg_temp.uid(4751)||'.jpg',pg_temp.uid(4702)),
  '42501','Esa foto no es tuya.','no usa la foto de otra persona');
select throws_ok(format('update public.usuarios set foto_perfil=%L where id=%L','https://otro.sitio/a.jpg',pg_temp.uid(4702)),
  '42501','Esa foto no es tuya.','ni una dirección cualquiera');
select is((select count(*)::int from storage.objects where bucket_id='fotos-perfil'),0,'ni ve los archivos ajenos');

select pg_temp.como(4701);
select is(public.enviar_mensaje_live(pg_temp.uid(4730),'Antes')->>'ok','true','escribe sin foto');
select lives_ok(format('update public.usuarios set foto_perfil=%L where id=%L',pg_temp.uid(4751)||'.jpg',pg_temp.uid(4701)),'elige su foto');
select is(public.enviar_mensaje_live(pg_temp.uid(4730),'Después')->>'ok','true','escribe con foto');
select pg_temp.como(null);
set local role anon;
select is((select count(*)::int from public.live_mensajes where live_id=pg_temp.uid(4730) and autor_foto=pg_temp.uid(4751)||'.jpg'),2,
  'el chat muestra la foto, también en lo ya escrito');
select is((select foto_perfil from public.perfiles_publicos where id=pg_temp.uid(4701)),pg_temp.uid(4751)||'.jpg','y el perfil público');
select throws_ok('select usuario_id from public.live_mensajes','42501',null,'la cuenta del autor sigue sin verse');
set local role authenticated;
select pg_temp.como(4701);
select lives_ok(format('update public.usuarios set foto_perfil=null where id=%L',pg_temp.uid(4701)),'la quita');
select is((select count(*)::int from public.live_mensajes where live_id=pg_temp.uid(4730) and autor_foto is not null),0,'y sale del chat');
select lives_ok('select pg_temp.subir(n,4701) from generate_series(4760,4778) n','hasta 20 por día');
select throws_ok('select pg_temp.subir(4779,4701)','42501','Llegaste al límite de 20 fotos en 24 horas.','y no más');

select * from finish();
rollback;
