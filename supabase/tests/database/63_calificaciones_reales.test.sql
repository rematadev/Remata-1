-- Solo quien ganó la subasta califica, a quien se la vendió y una vez.
begin;
select no_plan();
create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)), true) $$;
create function pg_temp.subasta(k int, p_estado text, ganador int) returns void language plpgsql as $$
begin
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(8500+k), pg_temp.uid(9001), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en,ganador_id,total_pujas)
  values (pg_temp.uid(8700+k), pg_temp.uid(8500+k), pg_temp.uid(9001), p_estado::public.estado_subasta, 100, 10,'BOB',
    now() - interval '2 days', now() + case when p_estado = 'activa' then interval '1 day' else interval '-1 day' end,
    pg_temp.uid(ganador), 1);
end $$;
create function pg_temp.calificar(autor int, destino int, orden text) returns text language sql as $$
  select format('insert into public.calificaciones(orden_id, autor_id, destinatario_id, puntaje) values (%L, %L, %L, 5)',
    orden, pg_temp.uid(autor), pg_temp.uid(destino)) $$;

insert into auth.users(id, phone, phone_confirmed_at)
select pg_temp.uid(n), '5917000' || n, now() from unnest(array[9001,9002,9003]) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7222' || n, 'Nombre Apellido' from unnest(array[9001,9002,9003]) n;
select pg_temp.subasta(1, 'finalizada', 9002);
select pg_temp.subasta(2, 'activa', 9002);

select ok(not has_function_privilege('anon', 'moderacion.puede_calificar(text,uuid)', 'execute'), 'sin cuenta no se consulta');

select pg_temp.como(9003);
set local role authenticated;
select throws_ok(pg_temp.calificar(9003, 9001, 'inventada'), '42501', null, 'una compra inventada no vale');
select throws_ok(pg_temp.calificar(9003, 9001, pg_temp.uid(8701)::text), '42501', null, 'quien no ganó no califica');
select throws_ok(pg_temp.calificar(9002, 9001, pg_temp.uid(8701)::text), '42501', null, 'ni en nombre de otra persona');
select pg_temp.como(9001);
select throws_ok(pg_temp.calificar(9001, 9001, pg_temp.uid(8701)::text), '42501', null, 'quien vende no se califica');
select throws_ok(pg_temp.calificar(9001, 9002, pg_temp.uid(8701)::text), '42501', null, 'ni califica a quien compró');
select pg_temp.como(9002);
select throws_ok(pg_temp.calificar(9002, 9003, pg_temp.uid(8701)::text), '42501', null, 'solo a quien vendió');
select throws_ok(pg_temp.calificar(9002, 9001, pg_temp.uid(8702)::text), '42501', null, 'con la subasta en curso no');
select throws_ok(pg_temp.calificar(9002, 9001, '{' || pg_temp.uid(8701) || '}'), '42501', null, 'el id escrito de otra forma no vale');
select lives_ok(pg_temp.calificar(9002, 9001, pg_temp.uid(8701)::text), 'quien ganó califica');
select throws_ok(pg_temp.calificar(9002, 9001, pg_temp.uid(8701)::text), '23505', null, 'una sola vez');
reset role;
set local role anon;
select throws_ok(pg_temp.calificar(9002, 9001, pg_temp.uid(8701)::text), '42501', null, 'sin sesión tampoco');
reset role;
select * from finish();
rollback;
