-- S3: cierres con falla anotados, con espera creciente, tope por vuelta y listado para administración.
begin;
select plan(30);

update public.subastas set estado = 'cancelada' where estado = 'activa';

insert into auth.users(id) select ('00000000-0000-0000-0000-00000000' || n)::uuid from unnest(array[6801,6802,6803,6804]) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7100' || n, 'Persona ' || n from unnest(array[6801,6802,6803,6804]) as n;
insert into moderacion.administradores(usuario_id) values ('00000000-0000-0000-0000-000000006803');

-- p_vendedor = p_ganador rompe ordenes_partes_chk: es la falla de prueba.
create function pg_temp.subasta(p_n int, p_ganador int, p_vence interval, p_vendedor int default 6801) returns uuid language plpgsql as $f$
declare
  v_producto uuid := ('00000000-0000-0000-0068-' || lpad(p_n::text, 12, '0'))::uuid;
  v_subasta uuid := ('00000000-0000-0000-0168-' || lpad(p_n::text, 12, '0'))::uuid;
  v_vendedor uuid := ('00000000-0000-0000-0000-00000000' || p_vendedor)::uuid;
begin
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,condicion,estado,precio_base)
  values (v_producto, v_vendedor, 'otros','otros-otros','Producto ' || p_n,'buen_estado','en_subasta',100);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,total_pujas,ganador_id,inicia_en,finaliza_en)
  values (v_subasta, v_producto, v_vendedor, 'activa', 200, 1,
    ('00000000-0000-0000-0000-00000000' || p_ganador)::uuid, now() - interval '30 days', now() - p_vence);
  return v_subasta;
end $f$;
create temporary table rota as select pg_temp.subasta(1, 6801, '1 hour') as id;
grant select on rota to anon, authenticated;
create function pg_temp.vencer() returns void language sql as
  $f$ update moderacion.cierres_fallidos set proximo_intento_en = now() - interval '1 second' $f$;
create function pg_temp.espera() returns table(intentos int, espera interval) language sql as
  $f$ select intentos, proximo_intento_en - ultimo_intento_en from moderacion.cierres_fallidos, rota where subasta_id = rota.id $f$;

-- S3a
select is(public.finalizar_subastas_vencidas(), 0, 'la falla no cuenta como cierre');
select results_eq($$select sqlstate, restriccion, intentos, ultimo_intento_en, proximo_intento_en from moderacion.cierres_fallidos, rota where subasta_id = rota.id$$,
  $$select '23514', 'ordenes_partes_chk', 1, now(), now() + interval '1 minute'$$, 'la falla queda anotada');
select columns_are('moderacion', 'cierres_fallidos',
  array['subasta_id','sqlstate','restriccion','intentos','ultimo_intento_en','proximo_intento_en'], 'sin mensaje ni datos personales');

-- S3b: abrir la página (también anónimo) respeta la espera.
set local role anon;
select is(public.finalizar_subastas_vencidas((select id from rota)), 0, 'llamada anónima antes de tiempo');
reset role;
select is(public.finalizar_subastas_vencidas(), 0, 'vuelta general antes de tiempo');
select results_eq('select * from pg_temp.espera()', $$values (1, interval '1 minute')$$, 'no se reintenta ni se acorta la espera');
select pg_temp.vencer(), public.finalizar_subastas_vencidas();
select results_eq('select * from pg_temp.espera()', $$values (2, interval '5 minutes')$$, 'segundo intento: 5 minutos');
select pg_temp.vencer(), public.finalizar_subastas_vencidas();
select results_eq('select * from pg_temp.espera()', $$values (3, interval '15 minutes')$$, 'tercer intento: 15 minutos');
select pg_temp.vencer(), public.finalizar_subastas_vencidas();
select results_eq('select * from pg_temp.espera()', $$values (4, interval '60 minutes')$$, 'cuarto intento: 60 minutos');
select pg_temp.vencer(), public.finalizar_subastas_vencidas();
select results_eq('select * from pg_temp.espera()', $$values (5, interval '60 minutes')$$, 'después, cada hora');

-- S3d: solo quien administra.
select ok(not has_table_privilege(r, 'moderacion.cierres_fallidos', 'select,insert,update,delete'), r || ' no toca la tabla')
  from unnest(array['anon','authenticated','service_role']) as r;
select ok((select relrowsecurity from pg_class where oid = 'moderacion.cierres_fallidos'::regclass), 'RLS activado');
set local role anon;
select throws_ok('select public.listar_cierres_fallidos_admin()', '42501', null, 'anon no puede listar');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000006802"}';
select is(public.listar_cierres_fallidos_admin()->>'ok', 'false', 'una cuenta común no puede listar');
select is(public.listar_cierres_fallidos_admin()->'cierres', null, 'ni recibe filas');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000006803"}';
select is((public.listar_cierres_fallidos_admin()->'cierres'->0) - 'ultimo_intento_en' - 'proximo_intento_en',
  jsonb_build_object('subasta_id', (select id from rota), 'titulo', 'Producto 1', 'codigo', '23514', 'restriccion', 'ordenes_partes_chk', 'intentos', 5),
  'quien administra ve la falla');
reset role;
set local request.jwt.claims = '';

-- S3a: se borra sola al cerrar.
update public.subastas set ganador_id = '00000000-0000-0000-0000-000000006802' where id = (select id from rota);
select pg_temp.vencer();
select is(public.finalizar_subastas_vencidas(), 1, 'corregida la causa, cierra');
select is((select count(*)::int from moderacion.cierres_fallidos), 0, 'la anotación se borra al cerrar');

-- S3a: se borra si deja de estar pendiente por otro camino.
select pg_temp.subasta(2, 6801, '1 hour'), pg_temp.subasta(3, 6801, '1 hour');
select public.finalizar_subastas_vencidas();
update public.subastas set estado = 'cancelada' where id = '00000000-0000-0000-0168-000000000002';
update public.subastas set finaliza_en = now() + interval '1 hour' where id = '00000000-0000-0000-0168-000000000003';
select is((select count(*)::int from moderacion.cierres_fallidos), 0, 'cancelada o extendida: sin anotación');

-- S3c: tope de 200 por vuelta.
select count(pg_temp.subasta(n, 6802, '1 hour')) from generate_series(1001, 1201) as n;
select is(public.finalizar_subastas_vencidas(), 200, 'una vuelta procesa 200');
select is(public.finalizar_subastas_vencidas(), 1, 'la siguiente toma el resto');

-- S3c: las que fallan no dejan sin turno a las demás.
select count(pg_temp.subasta(n, 6801, '3 hours')) from generate_series(2001, 2200) as n;
select is(public.finalizar_subastas_vencidas(), 0, '200 fallan');
select pg_temp.vencer();
select count(pg_temp.subasta(n, 6802, '1 minute')) from generate_series(3001, 3200) as n;
select is(public.finalizar_subastas_vencidas(), 200, 'las nuevas pasan antes que los reintentos');
select is((select max(intentos) from moderacion.cierres_fallidos), 1, 'los reintentos esperan turno');
select pg_temp.subasta(4001, 6802, '1 minute');
select is(public.finalizar_subastas_vencidas(), 1, 'las frenadas por la espera no ocupan lugar');

-- S3c: las retenidas por revisión no ocupan lugar.
update public.subastas set estado = 'cancelada' where estado = 'activa';
select count(pg_temp.subasta(n, 6802, '5 hours', 6804)) from generate_series(5001, 5201) as n;
insert into moderacion.cuentas(usuario_id, estado) values ('00000000-0000-0000-0000-000000006804', 'en_revision');
select pg_temp.subasta(6001, 6802, '1 minute');
select is(public.finalizar_subastas_vencidas(), 1, 'con 201 retenidas delante, la sana cierra');
select is((select count(*)::int from moderacion.resultados_en_revision where resuelto_en is null and vendedor_id = '00000000-0000-0000-0000-000000006804'), 201, 'las retenidas quedan retenidas');
select is((select count(*)::int from moderacion.cierres_fallidos), 0, 'retenida no es falla');

select * from finish();
rollback;
