-- Levantar el bloqueo de quien soltó un producto o dejó vencer el pago.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create temp table datos(k text primary key, v uuid);
grant select, insert on datos to authenticated;
create function pg_temp.r(k text) returns uuid language sql as $$ select v from datos where datos.k = $1 $$;
create function pg_temp.reservar(n int) returns jsonb language sql
as $$ select public.reservar_producto_live(pg_temp.uid(n), 100) $$;
-- Al soltarse, lo que no está en pantalla vuelve a la lista: esto lo muestra otra vez.
create function pg_temp.mostrar() returns void language sql security definer
as $$ update public.live_productos set salio_en = now() where live_id = pg_temp.uid(4630) $$;
create function pg_temp.negado(n int) returns boolean language plpgsql as $$ begin
  perform pg_temp.como(n);
  return public.permitir_recompra_live(pg_temp.r('r1'))->>'codigo' = 'RESERVA_NO_ENCONTRADA'
    and public.listar_sin_recompra_live(pg_temp.uid(4630))->>'codigo' = 'LIVE_NO_ENCONTRADO';
end $$;
create function pg_temp.personas() returns text language sql
as $$ select string_agg(p->>'titulo' || ':' || (p->>'estado') || ':' || (p->>'comprador_nombre'), ',' order by p->>'titulo')
        from jsonb_array_elements(public.listar_sin_recompra_live(pg_temp.uid(4630))->'personas') p $$;

-- 4601 vendedor, 4602 modera productos, 4603 comprador, 4604 modera solo el chat, 4605 otro vendedor, 4606 moderador quitado
insert into auth.users(id, phone_confirmed_at) select pg_temp.uid(n), now() from generate_series(4601,4606) n;
insert into public.usuarios(id, telefono, nombre_completo) select pg_temp.uid(n), '7460' || n, 'Nombre Apellido' from generate_series(4601,4606) n;
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
select pg_temp.uid(n),pg_temp.uid(4601),'otros','otros-otros','P' || n,'Descripción original.','buen_estado','borrador',50 from generate_series(4621,4622) n;
insert into public.lives(id,vendedor_id,titulo,estado,iniciado_en) values (pg_temp.uid(4630),pg_temp.uid(4601),'Live','en_vivo',now());
insert into public.live_productos(id,live_id,producto_id,precio,orden,salio_en)
select pg_temp.uid(n+20),pg_temp.uid(4630),pg_temp.uid(n),100,n-4620,now() from generate_series(4621,4622) n;
insert into public.live_moderadores(live_id,usuario_id,puede_chat,puede_productos,puede_vendido,quitado_en) values
  (pg_temp.uid(4630),pg_temp.uid(4602),false,true,false,null),
  (pg_temp.uid(4630),pg_temp.uid(4604),true,false,true,null),
  (pg_temp.uid(4630),pg_temp.uid(4606),true,true,true,now());

set local role authenticated;
select pg_temp.como(4603);
insert into datos select 'r1', (pg_temp.reservar(4641)->>'reserva_id')::uuid;
insert into datos select 'r2', (pg_temp.reservar(4642)->>'reserva_id')::uuid;
select is(public.liberar_reserva(pg_temp.r('r1'))->>'ok','true','suelta uno');
select pg_temp.mostrar();
select is(pg_temp.reservar(4641)->>'codigo','RESERVA_VENCIDA_PREVIA','y no lo puede volver a comprar');
select is(public.permitir_recompra_live(pg_temp.r('r1'))->>'codigo','RESERVA_NO_ENCONTRADA','quien compra no se habilita solo');
select is(public.listar_sin_recompra_live(pg_temp.uid(4630))->>'codigo','LIVE_NO_ENCONTRADO','ni ve la lista');
select throws_ok(format('update public.live_reservas set rehabilitada_en=now() where id=%L',pg_temp.r('r1')),'42501',null,'ni escribe la tabla');
reset role;
update public.live_reservas set vence_en = now() - interval '1 second' where id = pg_temp.r('r2');
select public.vencer_reservas_live();
select pg_temp.mostrar();

set local role authenticated;
select ok(pg_temp.negado(n),'sin permiso no habilita ni ve la lista: ' || n) from unnest(array[4604,4605,4606]) n;
select pg_temp.como(null);
select is(public.permitir_recompra_live(pg_temp.r('r1'))->>'codigo','SIN_SESION','exige sesión');

select pg_temp.como(4601);
select is(pg_temp.personas(),'P4621:liberada:Nombre A.,P4622:vencida:Nombre A.','el vendedor ve a quien soltó y a quien se le venció');
select pg_temp.como(4602);
select is(pg_temp.personas(),'P4621:liberada:Nombre A.,P4622:vencida:Nombre A.','quien modera productos también');
select is(public.permitir_recompra_live(pg_temp.r('r1'))->>'ok','true','quien modera productos habilita');
select is(public.permitir_recompra_live(pg_temp.r('r1'))->>'ok','true','repetirlo no falla');
select is(pg_temp.personas(),'P4622:vencida:Nombre A.','y sale de la lista');
select pg_temp.como(4601);
select is((select count(*)::int from public.live_actividad where accion='recompra_permitida' and actor_id=pg_temp.uid(4602)),1,'queda registrado una vez');
select is((select count(*)::int from public.live_avisos where reserva_id=pg_temp.r('r1')),2,'no genera otro aviso');
select is(public.permitir_recompra_live(pg_temp.r('r2'))->>'ok','true','el vendedor habilita al que se le venció');

select pg_temp.como(4603);
select ok((select rehabilitada_en is not null from public.live_reservas where id=pg_temp.r('r1')),'quien compra ve que fue habilitado');
insert into datos select 'r3', (pg_temp.reservar(4641)->>'reserva_id')::uuid;
select ok(pg_temp.r('r3') is not null,'vuelve a comprar');
select is(pg_temp.reservar(4642)->>'ok','true','también el vencido');
select is(public.liberar_reserva(pg_temp.r('r3'))->>'ok','true','lo suelta otra vez');
select pg_temp.mostrar();
select is(pg_temp.reservar(4641)->>'codigo','RESERVA_VENCIDA_PREVIA','y queda bloqueado de nuevo');
select pg_temp.como(4601);
select is(public.finalizar_live(pg_temp.uid(4630))->>'ok','true','termina el live');
select is(public.permitir_recompra_live(pg_temp.r('r3'))->>'codigo','ESTADO_LIVE','terminado no se habilita');
select is(public.listar_sin_recompra_live(pg_temp.uid(4630))->'personas','[]'::jsonb,'ni hay a quién');

select * from finish();
rollback;
