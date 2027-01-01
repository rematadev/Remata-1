-- T1 del panel: niveles de administración, equipo y huecos cerrados (R1 a R10, D1 a D7).
begin;
select no_plan();

-- 7001 común, 7002 moderador, 7003 pagos, 7004 moderador+pagos, 7005 y 7006 dueños,
-- 7007 y 7008 cuentas comunes sobre las que se actúa.
create function pg_temp.uid(n int) returns uuid language sql immutable as
  $f$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $f$;
insert into auth.users(id, email) select pg_temp.uid(n), 'n' || n || '@test.local' from generate_series(7001, 7010) n;
insert into public.usuarios(id, telefono, nombre_completo, nombre_usuario)
select pg_temp.uid(n), '7100' || n, 'Persona Nivel' || n, 'nivel_' || n from generate_series(7001, 7010) n;
insert into moderacion.administradores(usuario_id, niveles) values
  (pg_temp.uid(7002), '{moderador}'), (pg_temp.uid(7003), '{pagos}'), (pg_temp.uid(7004), '{moderador,pagos}');
-- El alta a mano, sin niveles, sigue siendo Dueño.
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(7005)), (pg_temp.uid(7006));

select is((select niveles from moderacion.administradores where usuario_id = pg_temp.uid(7005)), '{dueno}'::text[],
  'el alta solo con usuario_id queda como Dueño');
select throws_ok(format($$update moderacion.administradores set niveles = %L where usuario_id = pg_temp.uid(7002)$$, v), '23514', null,
  'la tabla rechaza niveles ' || v)
  from unnest(array['{}', '{admin}', '{moderador,moderador}', '{dueno,pagos}', '{NULL}', '{{moderador}}']) v;

-- Grants.
select ok(not has_table_privilege(r, 'moderacion.administradores', 'select')
    and not has_table_privilege(r, 'moderacion.administradores', 'insert')
    and not has_table_privilege(r, 'moderacion.administradores', 'update')
    and not has_table_privilege(r, 'moderacion.administradores', 'delete'), r || ' no lee ni escribe el equipo')
  from unnest(array['anon', 'authenticated', 'service_role']) r;
select is((select coalesce(string_agg(r || ':' || f, ' ' order by r, f), '')
    from unnest(array['anon', 'service_role']) r,
         unnest(array['public.mis_niveles_remata()', 'public.es_admin_remata()', 'public.equipo_admin()',
           'public.buscar_para_equipo(text)', 'public.guardar_en_equipo(uuid,text[],text)',
           'public.quitar_del_equipo(uuid,text)', 'moderacion.tiene_nivel(text)']) f
   where has_function_privilege(r, f, 'execute')), '', 'ni anon ni service_role ejecutan las funciones de niveles');
select ok(has_function_privilege('authenticated', f, 'execute'), 'authenticated ejecuta ' || f)
  from unnest(array['public.mis_niveles_remata()', 'public.es_admin_remata()', 'public.equipo_admin()',
    'public.buscar_para_equipo(text)', 'public.guardar_en_equipo(uuid,text[],text)', 'public.quitar_del_equipo(uuid,text)']) f;

-- Nada nuevo se apoya en es_admin_remata() sin pasar por acá: la lista esperada está vacía.
select is((select coalesce(string_agg(x, ', ' order by x), '') from (
    select n.nspname || '.' || p.proname as x from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where p.prosrc ~ 'es_admin_remata'
    union all
    select schemaname || '.' || tablename || '.' || policyname from pg_policies
     where coalesce(qual, '') || coalesce(with_check, '') ~ 'es_admin_remata'
    union all
    select schemaname || '.' || viewname from pg_views where definition ~ 'es_admin_remata'
  ) t), '', 'ninguna función, política ni vista usa es_admin_remata()');
select is((select string_agg(n.nspname || '.' || p.proname, ', ' order by n.nspname, p.proname)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.prosrc ~ 'moderacion\.administradores'),
  'moderacion.es_del_equipo, moderacion.tiene_nivel, public.buscar_para_equipo, public.cuenta_admin, public.equipo_admin, public.guardar_en_equipo, public.mi_situacion_remata, public.mis_niveles_remata, public.moderar_cuenta, public.quitar_del_equipo',
  'solo estas funciones leen la tabla del equipo');
select is((select string_agg(tablename || '.' || policyname, ', ' order by tablename, policyname)
    from pg_policies where coalesce(qual, '') || coalesce(with_check, '') ~ 'tiene_nivel\(''pagos'''),
  'cobros.cobros_select, entregas.entregas_select, objects.evidencia_leer, objects.qr_cobro_leer, qr_vendedor.qr_vendedor_select, reclamo_agregados.reclamo_agregados_select, reclamos.reclamos_select, resoluciones.resoluciones_select',
  'las políticas de pagos');

-- Historial de base: un evento de cada tipo.
insert into moderacion.eventos(actor_id, objetivo_id, objetivo_tipo, accion, motivo)
select pg_temp.uid(7005), pg_temp.uid(7007), t, 'prueba', 'Motivo ' || t
  from unnest(array['cuenta', 'publicacion', 'subasta', 'orden', 'pago', 'qr', 'verificacion', 'equipo']) t;

create function pg_temp.como(n int) returns void language sql as $f$
  select set_config('request.jwt.claims',
    case when n is null then '{}' else json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text end, true);
$f$;

-- Qué funciones no le dicen que no a quien llama. Con ids que no existen, nada cambia.
create function pg_temp.permitidas() returns text language plpgsql as $f$
declare
  v_id uuid := gen_random_uuid();
  v_caso record;
  v_r jsonb;
  v_ok text[] := '{}';
begin
  for v_caso in select * from (values
    ('casos_remata', 'select public.casos_remata()'),
    ('numeros_remata', 'select public.numeros_remata()'),
    ('resolver_caso', $q$select public.resolver_caso($1, 'pagar_vendedor', 'x')$q$),
    ('marcar_pago_devuelto', 'select public.marcar_pago_devuelto($1)'),
    ('qr_por_comprobar', 'select public.qr_por_comprobar()'),
    ('abrir_foto_qr', $q$select public.abrir_foto_qr($1, 'vendedor', 'frente')$q$),
    ('aprobar_qr_cobro', 'select public.aprobar_qr_cobro($1)'),
    ('rechazar_qr_cobro', $q$select public.rechazar_qr_cobro($1, 'x')$q$),
    ('dar_de_baja_qr_cobro', $q$select public.dar_de_baja_qr_cobro($1, 'x')$q$),
    ('verificaciones_admin', $q$select public.verificaciones_admin('en_revision')$q$),
    ('abrir_foto_verificacion', $q$select public.abrir_foto_verificacion($1, 'selfie')$q$),
    ('aprobar_verificacion', $q$select public.aprobar_verificacion($1, true, true, true, '1234567')$q$),
    ('rechazar_verificacion', $q$select public.rechazar_verificacion($1, 'x')$q$),
    ('quitar_verificacion', $q$select public.quitar_verificacion($1, 'x')$q$),
    ('listar_cierres_fallidos_admin', 'select public.listar_cierres_fallidos_admin()'),
    ('listar_tags_admin', 'select public.listar_tags_admin()'),
    ('quitar_tag_live', $q$select public.quitar_tag_live($1, 'x')$q$),
    ('equipo_admin', 'select public.equipo_admin()'),
    ('buscar_para_equipo', $q$select public.buscar_para_equipo('nivel_7007')$q$),
    ('guardar_en_equipo', $q$select public.guardar_en_equipo($1, '{moderador}', 'x')$q$),
    ('quitar_del_equipo', $q$select public.quitar_del_equipo($1, 'x')$q$)
  ) as c(nombre, consulta) loop
    execute v_caso.consulta into v_r using v_id;
    if v_r->>'codigo' is distinct from 'NO_AUTORIZADO' and v_r->>'codigo' is distinct from 'SIN_SESION'
       and v_r->>'codigo' is distinct from 'CUENTA_RESTRINGIDA'
       and v_r->>'error' is distinct from 'No autorizado.' then
      v_ok := v_ok || v_caso.nombre;
    end if;
  end loop;
  if exists (select 1 from public.buscar_cuentas_admin('nivel_7007')) then v_ok := v_ok || 'buscar_cuentas_admin'::text; end if;
  if exists (select 1 from public.historial_admin()) then v_ok := v_ok || 'historial_admin'::text; end if;
  return (select coalesce(string_agg(x, ' ' order by x), '') from unnest(v_ok) x);
end $f$;

create temporary table matriz(quien text, esperado text) on commit drop;
insert into matriz
with m(f) as (values ('buscar_cuentas_admin historial_admin listar_cierres_fallidos_admin listar_tags_admin quitar_tag_live')),
     p(f) as (values ('abrir_foto_qr abrir_foto_verificacion aprobar_qr_cobro aprobar_verificacion buscar_cuentas_admin casos_remata dar_de_baja_qr_cobro historial_admin marcar_pago_devuelto numeros_remata qr_por_comprobar quitar_verificacion rechazar_qr_cobro rechazar_verificacion resolver_caso verificaciones_admin')),
     d(f) as (values ('buscar_para_equipo equipo_admin guardar_en_equipo quitar_del_equipo')),
     junta(quien, lista) as (
       select 'moderador', f from m union all select 'pagos', f from p
       union all select 'ambos', m.f || ' ' || p.f from m, p
       union all select 'dueno', m.f || ' ' || p.f || ' ' || d.f from m, p, d)
select quien, (select string_agg(distinct x, ' ' order by x) from unnest(string_to_array(lista, ' ')) x) from junta;
grant select on matriz to authenticated;

set local role anon;
select throws_ok(q, '42501', null, 'anon: ' || q) from unnest(array[
  'select public.es_admin_remata()', 'select public.mis_niveles_remata()', 'select public.equipo_admin()',
  $$select public.buscar_para_equipo('nivel')$$, $$select public.guardar_en_equipo(null, '{dueno}', 'x')$$,
  $$select public.quitar_del_equipo(null, 'x')$$, 'select public.casos_remata()', 'select public.historial_admin()',
  'select * from moderacion.administradores']) q;
reset role;

set local role authenticated;
select pg_temp.como(null);
select is(pg_temp.permitidas(), '', 'sin sesión: nada');
select is(public.mis_niveles_remata(), '{}'::text[], 'sin sesión: sin niveles');

select pg_temp.como(7001);
select is(pg_temp.permitidas(), '', 'cuenta común: nada');
select is(public.mis_niveles_remata(), '{}'::text[], 'cuenta común: sin niveles');
select is(public.es_admin_remata(), false, 'cuenta común: no es Dueño');
select throws_ok('select * from moderacion.administradores', '42501', null, 'no lee el equipo');
select throws_ok($$update moderacion.administradores set niveles = '{dueno}'$$, '42501', null, 'no escribe el equipo');

select pg_temp.como(7002);
select is(pg_temp.permitidas(), (select esperado from matriz where quien = 'moderador'), 'moderador: solo contenido');
select is(public.mis_niveles_remata(), '{moderador}'::text[], 'sus niveles');
select is(public.es_admin_remata(), false, 'moderador no es Dueño');
select is((select string_agg(objetivo_tipo, ' ' order by objetivo_tipo) from public.historial_admin()),
  'cuenta equipo publicacion subasta', 'el moderador no ve pagos, órdenes, QR ni carnets en el historial');

select pg_temp.como(7003);
select is(pg_temp.permitidas(), (select esperado from matriz where quien = 'pagos'), 'pagos: plata, QR e identidad');
select is(public.mis_niveles_remata(), '{pagos}'::text[], 'sus niveles');
select is((select count(*)::int from public.historial_admin()), 8, 'pagos ve todo el historial');
select is(public.moderar_cuenta(pg_temp.uid(7007), a, 'x'), false, 'pagos no sanciona: ' || a)
  from unnest(array['en_revision', 'baneada', 'reactivar']) a;

select pg_temp.como(7004);
select is(pg_temp.permitidas(), (select esperado from matriz where quien = 'ambos'), 'moderador y pagos: la suma, sin equipo');
select is(public.mis_niveles_remata(), '{moderador,pagos}'::text[], 'sus niveles');

select pg_temp.como(7005);
select is(pg_temp.permitidas(), (select esperado from matriz where quien = 'dueno'), 'dueño: todo');
select is(public.mis_niveles_remata(), '{dueno}'::text[], 'sus niveles');
select is(public.es_admin_remata(), true, 'es Dueño');

-- D1 y R8: el moderador pone en revisión y reactiva; banear y sacar un baneo es del Dueño.
select pg_temp.como(7002);
select is(public.moderar_cuenta(pg_temp.uid(7007), 'baneada', 'x'), false, 'el moderador no banea');
select is(public.moderar_cuenta(pg_temp.uid(7007), 'en_revision', 'x'), true, 'pone en revisión');
select is(public.moderar_cuenta(pg_temp.uid(7007), 'baneada', 'x'), false, 'ni banea una en revisión');
select is(public.moderar_cuenta(pg_temp.uid(7007), 'reactivar', 'x'), true, 'reactiva la que está en revisión');
select pg_temp.como(7005);
select is(public.moderar_cuenta(pg_temp.uid(7007), 'baneada', 'x'), true, 'el Dueño banea');
select pg_temp.como(7002);
select is(public.moderar_cuenta(pg_temp.uid(7007), a, 'x'), false, 'el moderador no toca una baneada: ' || a)
  from unnest(array['en_revision', 'reactivar']) a;
reset role;
select is((select estado from moderacion.cuentas where usuario_id = pg_temp.uid(7007)), 'baneada', 'sigue baneada');
set local role authenticated;
select pg_temp.como(7005);
select is(public.moderar_cuenta(pg_temp.uid(7007), 'reactivar', 'x'), true, 'el Dueño saca el baneo');
-- R5: nadie modera lo propio ni a alguien del equipo.
select is(public.moderar_cuenta(pg_temp.uid(n), 'en_revision', 'x'), false, 'el Dueño no modera al equipo: ' || n)
  from unnest(array[7002, 7005, 7006]) n;
select pg_temp.como(7002);
select is(public.moderar_cuenta(pg_temp.uid(n), 'en_revision', 'x'), false, 'el moderador tampoco: ' || n)
  from unnest(array[7002, 7003, 7005]) n;
reset role;

-- Cuenta restringida: pierde todo, sea cual sea el nivel.
insert into moderacion.cuentas(usuario_id, estado)
select pg_temp.uid(n), 'en_revision' from unnest(array[7002, 7003, 7004, 7006]) n;
set local role authenticated;
select pg_temp.como(7002);
select is(pg_temp.permitidas(), '', 'restringida: nada (7002)');
select is(public.mis_niveles_remata(), '{}'::text[], 'restringida: sin niveles (7002)');
select pg_temp.como(7003);
select is(pg_temp.permitidas(), '', 'restringida: nada (7003)');
select is(public.mis_niveles_remata(), '{}'::text[], 'restringida: sin niveles (7003)');
select pg_temp.como(7004);
select is(pg_temp.permitidas(), '', 'restringida: nada (7004)');
select is(public.mis_niveles_remata(), '{}'::text[], 'restringida: sin niveles (7004)');
select pg_temp.como(7006);
select is(pg_temp.permitidas(), '', 'restringida: nada (7006)');
select is(public.mis_niveles_remata(), '{}'::text[], 'restringida: sin niveles (7006)');
reset role;
delete from moderacion.cuentas where usuario_id in (pg_temp.uid(7002), pg_temp.uid(7003), pg_temp.uid(7004), pg_temp.uid(7006));

-- R5 en pagos, reclamos, QR, identidad y tags.
-- Filas mínimas, sin disparadores: solo importa quién es parte.
set local session_replication_role = replica;
create function pg_temp.fila(p_n int, p_vendedor int, p_comprador int) returns void language plpgsql as $f$
begin
  insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, estado, precio_base)
  values (pg_temp.uid(p_n + 200), pg_temp.uid(p_vendedor), 'otros', 'otros-otros', 'Producto ' || p_n, 'buen_estado', 'reservado', 10);
  insert into public.ordenes(id, subasta_id, producto_id, vendedor_id, comprador_id, monto, comision)
  values (pg_temp.uid(p_n), gen_random_uuid(), pg_temp.uid(p_n + 200), pg_temp.uid(p_vendedor), pg_temp.uid(p_comprador), 10, 0);
  insert into public.pagos(id, orden_id, comprador_id, vendedor_id, producto_id, monto, moneda, proveedor, referencia, contenido_qr, vence_en, estado)
  values (pg_temp.uid(p_n + 100), pg_temp.uid(p_n), pg_temp.uid(p_comprador), pg_temp.uid(p_vendedor), pg_temp.uid(p_n + 200),
    10, 'BOB', 'simulado', 'ref' || p_n, 'qr', now(), 'a_devolver');
end $f$;
-- 801: el moderador+pagos vende. 802: compra. 803: vende el dueño 7006. 804: compra el moderador. 805: ajena.
select pg_temp.fila(801, 7004, 7007), pg_temp.fila(802, 7007, 7004), pg_temp.fila(803, 7006, 7007),
  pg_temp.fila(804, 7007, 7002), pg_temp.fila(805, 7007, 7008);
insert into public.qr_vendedor(id, vendedor_id, imagen_path, contenido, vence_en, de_otra_persona, estado)
select pg_temp.uid(900 + n), pg_temp.uid(u), 'p' || n, 'contenido' || n, current_date + 100, false, 'en_revision'
  from (values (1, 7004), (2, 7002), (3, 7008)) v(n, u);
insert into moderacion.qr_fotos(path, qr_id, persona, tipo)
select 'foto-qr-' || n, pg_temp.uid(900 + n), 'vendedor', 'frente' from generate_series(1, 3) n;
insert into moderacion.qr_aperturas(path, admin_id, abierta_en, vence_en)
select 'foto-qr-' || n, pg_temp.uid(7004), now(), now() + interval '1 hour' from generate_series(1, 3) n;
insert into moderacion.verificaciones(id, usuario_id, nombre, apellido, nombre_completo, estado)
select pg_temp.uid(950 + n), pg_temp.uid(u), 'A', 'B', 'A B', 'en_revision'
  from (values (1, 7004), (2, 7002), (3, 7008)) v(n, u);
insert into moderacion.verificacion_fotos(path, verificacion_id, tipo)
select 'foto-ver-' || n, pg_temp.uid(950 + n), 'selfie' from generate_series(1, 3) n;
insert into moderacion.verificacion_aperturas(path, admin_id, abierta_en, vence_en)
select 'foto-ver-' || n, pg_temp.uid(7004), now(), now() + interval '1 hour' from generate_series(1, 3) n;
insert into public.lives(id, vendedor_id, titulo, estado)
select pg_temp.uid(960 + n), pg_temp.uid(u), 'Live', 'en_vivo' from (values (1, 7004), (2, 7002), (3, 7008)) v(n, u);
insert into public.live_tags(live_id, clave, tag, orden) select pg_temp.uid(960 + n), 'ropa', 'ropa', 1 from generate_series(1, 3) n;
insert into storage.objects(bucket_id, name) values
  ('evidencia-ordenes', 'x/' || gen_random_uuid() || '/a.jpg'), ('qr-cobro', 'x/a.jpg');
insert into public.cobros(orden_id, pago_id, vendedor_id, monto, comision, neto, moneda)
values (pg_temp.uid(805), pg_temp.uid(905), pg_temp.uid(7007), 10, 0, 10, 'BOB');
insert into public.entregas(orden_id, registrada_en, libera_en) values (pg_temp.uid(805), now(), now());
insert into public.reclamos(orden_id, motivo, created_at, vendedor_vence_en, remata_vence_en)
values (pg_temp.uid(805), 'no_llego', now(), now(), now());
insert into public.reclamo_agregados(orden_id, texto) values (pg_temp.uid(805), 'x');
insert into public.resoluciones(orden_id, decision, explicacion) values (pg_temp.uid(805), 'pagar_vendedor', 'x');
set local session_replication_role = origin;

-- Las políticas: solo Pagos y soporte y el Dueño leen lo ajeno.
create function pg_temp.lee() returns text language sql as $f$
  select concat_ws(' ',
    (select count(*) from public.cobros), (select count(*) from public.entregas), (select count(*) from public.reclamos),
    (select count(*) from public.reclamo_agregados), (select count(*) from public.resoluciones),
    (select count(*) from public.qr_vendedor),
    (select count(*) from storage.objects where bucket_id = 'evidencia-ordenes' and name like 'x/%'),
    (select count(*) from storage.objects where bucket_id = 'qr-cobro' and name = 'x/a.jpg'));
$f$;
set local role authenticated;
select pg_temp.como(7002);
select is(pg_temp.lee(), '0 0 0 0 0 1 0 0', 'el moderador solo ve su propio QR');
select pg_temp.como(7001);
select is(pg_temp.lee(), '0 0 0 0 0 0 0 0', 'una cuenta común no ve nada');
select pg_temp.como(7003);
select is(pg_temp.lee(), '1 1 1 1 1 3 1 1', 'lee pagos: 7003');
select pg_temp.como(7005);
select is(pg_temp.lee(), '1 1 1 1 1 3 1 1', 'lee pagos: 7005');

-- Lo propio (7004 tiene moderador y pagos) y lo del equipo.
select pg_temp.como(7004);
select is(public.resolver_caso(pg_temp.uid(n), 'pagar_vendedor', 'x')->>'codigo', 'NO_AUTORIZADO', 'no resuelve lo propio ni lo del equipo: ' || n)
  from unnest(array[801, 802, 803, 804]) n;
select is(public.marcar_pago_devuelto(pg_temp.uid(n))->>'codigo', 'ES_PROPIA', 'no marca devuelto su pago: ' || n)
  from unnest(array[901, 902]) n;
select is(public.marcar_pago_devuelto(pg_temp.uid(n))->>'codigo', 'NO_AUTORIZADO', 'ni el de alguien del equipo: ' || n)
  from unnest(array[903, 904]) n;
select is(public.abrir_foto_qr(pg_temp.uid(n), 'vendedor', 'frente')->>'codigo', 'NO_AUTORIZADO', 'no abre ese QR: ' || n)
  from unnest(array[901, 902]) n;
select is(public.aprobar_qr_cobro(pg_temp.uid(n))->>'codigo', 'NO_AUTORIZADO', 'no aprueba ese QR: ' || n) from unnest(array[901, 902]) n;
select is(public.rechazar_qr_cobro(pg_temp.uid(n), 'x')->>'codigo', 'NO_AUTORIZADO', 'no rechaza ese QR: ' || n) from unnest(array[901, 902]) n;
select is(public.dar_de_baja_qr_cobro(pg_temp.uid(n), 'x')->>'codigo', 'NO_AUTORIZADO', 'no da de baja ese QR: ' || n) from unnest(array[901, 902]) n;
select is(public.puede_ver_foto_qr('foto-qr-' || n), false, 'no ve la foto del QR ' || n) from unnest(array[1, 2]) n;
select is(public.puede_ver_foto_qr('foto-qr-3'), true, 'la de una cuenta ajena sí');
select is((select count(*)::int from jsonb_array_elements(public.qr_por_comprobar()->'qrs') x where (x->>'puede_revisar')::boolean), 1,
  'solo puede revisar el QR ajeno');
select is(public.abrir_foto_verificacion(pg_temp.uid(951), 'selfie')->>'codigo', 'ES_PROPIA', 'su verificación no');
select is(public.abrir_foto_verificacion(pg_temp.uid(952), 'selfie')->>'codigo', 'NO_AUTORIZADO', 'la de alguien del equipo tampoco');
select is(public.rechazar_verificacion(pg_temp.uid(952), 'x')->>'codigo', 'NO_AUTORIZADO', 'ni la rechaza');
select is(public.puede_ver_foto_verificacion('foto-ver-' || n), false, 'no ve la foto de verificación ' || n) from unnest(array[1, 2]) n;
select is(public.puede_ver_foto_verificacion('foto-ver-3'), true, 'la de una cuenta ajena sí');
select is(public.quitar_tag_live(pg_temp.uid(961), 'ropa')->>'codigo', 'ES_PROPIA', 'no saca tags de su live');
select is(public.quitar_tag_live(pg_temp.uid(962), 'ropa')->>'codigo', 'NO_AUTORIZADO', 'ni del live de alguien del equipo');
select is((public.quitar_tag_live(pg_temp.uid(963), 'ropa')->>'ok')::boolean, true, 'del live ajeno sí');
select is(public.marcar_pago_devuelto(pg_temp.uid(905))->>'estado', 'devuelto', 'un pago ajeno sí se marca');
reset role;
select is((select string_agg(estado::text, ' ' order by id) from public.pagos where id between pg_temp.uid(901) and pg_temp.uid(905)),
  'a_devolver a_devolver a_devolver a_devolver devuelto', 'lo rechazado no cambió los pagos');
select is((select count(*)::int from public.live_tags where live_id in (pg_temp.uid(961), pg_temp.uid(962))), 2, 'ni los tags');
select is((select count(*)::int from public.qr_vendedor where estado = 'en_revision' and id in (pg_temp.uid(901), pg_temp.uid(902))), 2, 'ni los QR');

-- El Dueño (7005) sí resuelve lo de alguien de su equipo, nunca lo propio (7006 vende en 803).
reset role;
set local role authenticated;
select pg_temp.como(7005);
select is(public.marcar_pago_devuelto(pg_temp.uid(904))->>'estado', 'devuelto', 'el Dueño marca el pago de alguien del equipo');
select is(public.quitar_tag_live(pg_temp.uid(962), 'ropa'), '{"ok":true}'::jsonb, 'y saca tags de su live');
select is(public.abrir_foto_verificacion(pg_temp.uid(952), 'selfie')->>'codigo' is distinct from 'NO_AUTORIZADO', true, 'y revisa su identidad');
select pg_temp.como(7006);
select is(public.marcar_pago_devuelto(pg_temp.uid(903))->>'codigo', 'ES_PROPIA', 'lo propio ni el Dueño');
reset role;

-- Equipo.
create temporary table antes on commit drop as
  select (select jsonb_agg(to_jsonb(a) order by usuario_id) from moderacion.administradores a) as equipo,
         (select count(*) from moderacion.eventos) as eventos;
grant select on antes to authenticated;
create function pg_temp.sin_cambios() returns boolean language sql security definer as $f$
  select equipo = (select jsonb_agg(to_jsonb(a) order by usuario_id) from moderacion.administradores a)
     and eventos = (select count(*) from moderacion.eventos) from antes;
$f$;
set local role authenticated;
select pg_temp.como(7005);
select is(public.guardar_en_equipo(pg_temp.uid(7999), '{moderador}', 'x')->>'codigo', 'NO_ENCONTRADA', 'cuenta que no existe');
select is(public.guardar_en_equipo(pg_temp.uid(7008), v::text[], 'x')->>'codigo', 'NIVELES_INVALIDOS', 'niveles inválidos: ' || v)
  from unnest(array['{}', '{admin}', '{moderador,moderador}', '{dueno,pagos}', '{NULL}']) v;
select is(public.guardar_en_equipo(pg_temp.uid(7008), null, 'x')->>'codigo', 'NIVELES_INVALIDOS', 'sin niveles');
select is(public.guardar_en_equipo(pg_temp.uid(7008), '{moderador}', m)->>'codigo', 'MOTIVO_INVALIDO', 'motivo inválido')
  from unnest(array[null, '', E'  \n ', repeat('a', 501)]) m;
select is(public.quitar_del_equipo(pg_temp.uid(7002), ' ')->>'codigo', 'MOTIVO_INVALIDO', 'quitar pide motivo');
select is(public.quitar_del_equipo(pg_temp.uid(7008), 'x')->>'codigo', 'NO_ENCONTRADA', 'no está en el equipo');
select ok(pg_temp.sin_cambios(), 'lo rechazado no cambia el equipo ni deja evento');

select is(public.guardar_en_equipo(pg_temp.uid(7008), '{pagos,moderador}', '  Entra  '), '{"ok":true}'::jsonb, 'suma');
select is(public.guardar_en_equipo(pg_temp.uid(7008), '{moderador,pagos}', 'Otra vez'), '{"ok":true}'::jsonb, 'repetir no cambia nada');
select is(public.guardar_en_equipo(pg_temp.uid(7008), '{pagos}', repeat('b', 500)), '{"ok":true}'::jsonb, 'cambia');
select is((select x->'niveles' from jsonb_array_elements(public.equipo_admin()->'equipo') x where x->>'id' = pg_temp.uid(7008)::text),
  '["pagos"]'::jsonb, 'el equipo lo muestra');
select is((select x - 'desde' from jsonb_array_elements(public.equipo_admin()->'equipo') x where x->>'id' = pg_temp.uid(7002)::text),
  jsonb_build_object('id', pg_temp.uid(7002), 'nombre', 'Persona Nivel7002', 'usuario', 'nivel_7002',
    'niveles', array['moderador'], 'restringida', false), 'qué devuelve el equipo');
select is(public.quitar_del_equipo(pg_temp.uid(7008), 'Sale'), '{"ok":true}'::jsonb, 'quita');
reset role;
select is((select string_agg(accion || ':' || motivo, ' | ' order by id) from moderacion.eventos where objetivo_id = pg_temp.uid(7008) and objetivo_tipo = 'equipo'),
  'equipo_sumado:Entra | equipo_cambiado:' || repeat('b', 500) || ' | equipo_quitado:Sale', 'cada cambio deja evento');

-- Cuenta restringida: no se suma.
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(7008), 'baneada');
set local role authenticated;
select pg_temp.como(7005);
select is(public.guardar_en_equipo(pg_temp.uid(7008), '{moderador}', 'x')->>'codigo', 'CUENTA_RESTRINGIDA', 'una cuenta restringida no entra');

-- Buscar para el equipo: por usuario, pocos y sin datos de contacto.
select is(public.buscar_para_equipo(' @NIVEL_7007 '),
  jsonb_build_object('ok', true, 'usuarios', jsonb_build_array(jsonb_build_object(
    'id', pg_temp.uid(7007), 'nombre', 'Persona Nivel7007', 'usuario', 'nivel_7007', 'en_equipo', false))), 'solo id, nombre, usuario y equipo');
select is(jsonb_array_length(public.buscar_para_equipo('nivel')->'usuarios'), 5, 'a lo sumo cinco');
select is(public.buscar_para_equipo(q)->'usuarios', '[]'::jsonb, 'sin resultados: ' || coalesce(q, 'null'))
  from unnest(array[null, '', 'n', '%%', '__', 'Persona', '71007007']) q;

-- Siempre queda un Dueño, y un Dueño suspendido no cuenta.
reset role;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(7006), 'en_revision');
set local role authenticated;
select pg_temp.como(7005);
select is(public.quitar_del_equipo(pg_temp.uid(7005), 'x')->>'codigo', 'ULTIMO_DUENO', 'no se va el último Dueño activo');
select is(public.guardar_en_equipo(pg_temp.uid(7005), '{moderador,pagos}', 'x')->>'codigo', 'ULTIMO_DUENO', 'ni se baja de nivel');
reset role;
delete from moderacion.cuentas where usuario_id = pg_temp.uid(7006);
set local role authenticated;
select is(public.guardar_en_equipo(pg_temp.uid(7005), '{moderador}', 'x'), '{"ok":true}'::jsonb, 'con otro Dueño activo, se baja');
select is(public.guardar_en_equipo(pg_temp.uid(7005), '{dueno}', 'x')->>'codigo', 'NO_AUTORIZADO', 'y ya no maneja el equipo');
select pg_temp.como(7006);
select is(public.quitar_del_equipo(pg_temp.uid(7006), 'x')->>'codigo', 'ULTIMO_DUENO', 'queda al menos uno');
reset role;

-- El vendedor no cambia por fuera lo que ya tiene pujas.
insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, descripcion, condicion, estado, precio_base)
select pg_temp.uid(n), pg_temp.uid(7009), 'otros', 'otros-otros', 'Producto ' || n, 'Descripción', 'buen_estado', 'en_subasta', 10
  from unnest(array[971, 972]) n;
set local session_replication_role = replica;
insert into public.subastas(id, producto_id, vendedor_id, estado, precio_actual, total_pujas, inicia_en, finaliza_en)
values (pg_temp.uid(981), pg_temp.uid(971), pg_temp.uid(7009), 'activa', 10, 0, now(), now() + interval '1 day'),
       (pg_temp.uid(982), pg_temp.uid(972), pg_temp.uid(7009), 'activa', 10, 0, now(), now() + interval '1 day');
set local session_replication_role = origin;

create temporary table cambios(campo text, sentencia text) on commit drop;
insert into cambios values
  ('título', $$update public.productos set titulo = 'Otro título' where id = %L$$),
  ('descripción', $$update public.productos set descripcion = 'Otra descripción' where id = %L$$),
  ('precio base', $$update public.productos set precio_base = 11 where id = %L$$),
  ('condición', $$update public.productos set condicion = 'como_nuevo' where id = %L$$),
  ('categoría', $$update public.productos set categoria_id = 'hogar', subcategoria_id = (select id from public.subcategorias where categoria_id = 'hogar' order by id limit 1) where id = %L$$),
  ('subcategoría', $$update public.productos set subcategoria_id = (select s.id from public.subcategorias s where s.categoria_id = productos.categoria_id and s.id <> productos.subcategoria_id order by s.id limit 1) where id = %L$$);
grant select on cambios to authenticated, service_role;

set local role authenticated;
select pg_temp.como(7009);
select lives_ok(format(sentencia, pg_temp.uid(972)), 'sin pujas cambia ' || campo) from cambios;
select pg_temp.como(7010);
select is((public.procesar_puja(pg_temp.uid(981), pg_temp.uid(7010), 100)->>'ok')::boolean, true, 'entra una puja');
reset role;
create temporary table foto on commit drop as select to_jsonb(p) - 'updated_at' - 'actividad_en' as fila from public.productos p where id = pg_temp.uid(971);
set local role authenticated;
select pg_temp.como(7009);
select throws_ok(format(sentencia, pg_temp.uid(971)), '42501', 'Con pujas ya no se puede cambiar lo publicado.', 'con pujas no cambia ' || campo) from cambios;
select throws_ok(format($$update public.productos set moneda = 'USD' where id = %L$$, pg_temp.uid(971)), '42501', 'La moneda tiene que ser BOB.', 'la moneda ya está fija en BOB');
select lives_ok(format($$update public.productos set titulo = titulo, tienda_id = null where id = %L$$, pg_temp.uid(971)),
  'reenviar lo mismo o tocar la tienda sigue andando');
reset role;
select is((select to_jsonb(p) - 'updated_at' - 'actividad_en' from public.productos p where id = pg_temp.uid(971)), (select fila from foto), 'no cambió nada');
set local role service_role;
select lives_ok(format(sentencia, pg_temp.uid(971)), 'service_role sigue pudiendo: ' || campo) from cambios where campo = 'título';
reset role;

select * from finish();
rollback;
