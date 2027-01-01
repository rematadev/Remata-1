-- QR del vendedor: carga, comprobación del nombre, revisión con carnets, cambio, baja y pago simulado.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.hoy() returns date language sql as $$ select (now() at time zone 'America/La_Paz')::date $$;
create function pg_temp.cod(x jsonb) returns text language sql
as $$ select coalesce(x->>'codigo', x->>'estado', x->>'ok') $$;

-- Imagen k del QR y foto f de la revisión de quien sube.
create function pg_temp.img(n int, k int) returns text language sql
as $$ select pg_temp.uid(n) || '/' || pg_temp.uid(7000 + k) || '.jpg' $$;
create function pg_temp.foto(n int, f int) returns text language sql
as $$ select pg_temp.uid(n) || '/' || pg_temp.uid(f) || '.jpg' $$;
create function pg_temp.subir(bucket text, ruta text) returns void language sql
as $$ insert into storage.objects(bucket_id, name) values (bucket, ruta) $$;
create function pg_temp.cargar(n int, k int, contenido text, otra boolean default false, vence date default null)
returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  if not pg_temp.existe('qr-cobro', pg_temp.img(n,k)) then perform pg_temp.subir('qr-cobro', pg_temp.img(n,k)); end if;
  return pg_temp.cod(public.cargar_qr_cobro(pg_temp.img(n,k), contenido, coalesce(vence, pg_temp.hoy() + 730), otra, true));
end $$;
-- Sube las seis fotos base+1..base+6 y devuelve sus rutas.
create function pg_temp.seis(n int, base int) returns text[] language plpgsql as $$
declare r text[] := '{}'; f int;
begin
  perform pg_temp.como(n);
  for f in 1..6 loop
    if not pg_temp.existe('revision-qr', pg_temp.foto(n, base + f)) then perform pg_temp.subir('revision-qr', pg_temp.foto(n, base + f)); end if;
    r := r || pg_temp.foto(n, base + f);
  end loop;
  return r;
end $$;

-- Lecturas y cambios sin RLS.
create function pg_temp.existe(bucket text, ruta text) returns boolean language sql security definer
as $$ select exists (select 1 from storage.objects where bucket_id = bucket and name = ruta) $$;
create function pg_temp.q(k int) returns uuid language sql security definer
as $$ select id from public.qr_vendedor where imagen_path like '%/' || pg_temp.uid(7000 + k) || '.jpg' $$;
create function pg_temp.qe(k int) returns text language sql security definer
as $$ select estado::text from public.qr_vendedor where id = pg_temp.q(k) $$;
create function pg_temp.enviar(n int, k int, base int, titular text default 'Rosa Vargas') returns text language plpgsql as $$
declare r text[];
begin
  r := pg_temp.seis(n, base);
  return pg_temp.cod(public.enviar_fotos_qr(pg_temp.q(k), titular, r));
end $$;
create function pg_temp.aprobar(k int, carnet text default null, n int default 5006) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.aprobar_qr_cobro(pg_temp.q(k), true, true, true, true, carnet));
end $$;
create function pg_temp.abrir_todas(k int, n int default 5006) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return (select string_agg(distinct pg_temp.cod(public.abrir_foto_qr(pg_temp.q(k), p, t)), ',')
            from unnest(array['vendedor','titular']) p, unnest(array['frente','dorso','con_carnet']) t);
end $$;
create function pg_temp.rechazar(k int, motivo text default 'No se lee el papel.', n int default 5006) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.rechazar_qr_cobro(pg_temp.q(k), motivo));
end $$;
create function pg_temp.cancelar(n int, k int) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.cancelar_qr_cobro(pg_temp.q(k)));
end $$;
create function pg_temp.baja(k int, motivo text default 'Lo pidió el titular.', n int default 5006) returns text language plpgsql as $$
begin
  perform pg_temp.como(n);
  return pg_temp.cod(public.dar_de_baja_qr_cobro(pg_temp.q(k), motivo));
end $$;
create function pg_temp.mio(n int) returns jsonb language plpgsql as $$
begin
  perform pg_temp.como(n);
  return public.mi_qr_cobro();
end $$;

-- Orden k pagada con el flujo real y confirmada por quien compra (queda para pagarle al vendedor).
create function pg_temp.o(k int) returns uuid language sql as $$ select pg_temp.uid(5300 + k) $$;
create function pg_temp.crear_orden(k int, vendedor int) returns void language sql security definer as $$
  insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
  values (pg_temp.uid(5100+k), pg_temp.uid(vendedor), 'otros','otros-otros','Producto ' || k,'Descripción.','buen_estado','reservado',50);
  insert into public.subastas(id,producto_id,vendedor_id,estado,precio_actual,incremento_minimo,moneda,inicia_en,finaliza_en)
  values (pg_temp.uid(5200+k), pg_temp.uid(5100+k), pg_temp.uid(vendedor), 'finalizada', 100, 10,'BOB', now() - interval '2 days', now() - interval '1 day');
  insert into public.ordenes(id,subasta_id,producto_id,vendedor_id,comprador_id,monto,comision,estado)
  values (pg_temp.o(k), pg_temp.uid(5200+k), pg_temp.uid(5100+k), pg_temp.uid(vendedor), pg_temp.uid(5002), 100,
    public.calcular_comision(100), 'pago_pendiente');
$$;
create function pg_temp.vender(k int, vendedor int) returns void language plpgsql as $$
declare x jsonb;
begin
  perform pg_temp.crear_orden(k, vendedor);
  perform pg_temp.como(5002);
  x := public.crear_pago_orden(pg_temp.o(k));
  perform public.simular_pago((x->>'pago_id')::uuid);
  perform pg_temp.como(vendedor);
  perform public.marcar_entregado(pg_temp.o(k));
  perform pg_temp.como(5002);
  perform public.confirmar_recepcion(pg_temp.o(k));
end $$;
-- estado del cobro : imagen del QR con que se pagó
create function pg_temp.cobro(k int) returns text language sql security definer as $$
  select c.estado::text || coalesce(':' || (select right(split_part(q.imagen_path, '.', 1), 4) from public.qr_vendedor q where q.id = c.qr_id), '')
    from public.cobros c where c.orden_id = pg_temp.o(k) $$;
create function pg_temp.cron() returns int language sql security definer
as $$ select public.pagar_cobros_pendientes() $$;
create function pg_temp.regir(k int) returns void language sql security definer
as $$ update public.qr_vendedor set rige_desde = clock_timestamp() where id = pg_temp.q(k) $$;
create function pg_temp.vence(k int, dias int) returns void language sql security definer
as $$ update public.qr_vendedor set vence_en = pg_temp.hoy() + dias where id = pg_temp.q(k) $$;
create function pg_temp.suspender(n int, si boolean default true) returns void language plpgsql security definer as $$
begin
  if si then insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(n), 'en_revision');
  else delete from moderacion.cuentas where usuario_id = pg_temp.uid(n); end if;
end $$;
-- Imita el borrado por la API de Storage.
create function pg_temp.borrar_objeto(ruta text) returns void language plpgsql security definer as $$
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'revision-qr' and name = ruta;
end $$;
create function pg_temp.envejecer(ruta text) returns void language sql security definer
as $$ update storage.objects set created_at = now() - interval '25 hours' where name = ruta $$;
create function pg_temp.visibles(n int) returns int language plpgsql as $$
begin
  perform pg_temp.como(n);
  return (select count(*) from storage.objects where bucket_id = 'revision-qr');
end $$;
create function pg_temp.pendientes_borrar() returns int language sql security definer
as $$ select count(*)::int from public.fotos_qr_para_borrar(1000) $$;

-- 5001, 5007, 5008, 5010 venden; 5002 compra; 5005 tercero; 5006 y 5009 administran; 5011 sin verificar.
insert into auth.users(id, phone_confirmed_at)
select pg_temp.uid(n), case when n <> 5011 then now() end from generate_series(5001,5012) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7480' || n, case when n = 5009 then 'Rosa Vargas' else 'Nombre Apellido' end from generate_series(5001,5012) n;
insert into moderacion.administradores(usuario_id) values (pg_temp.uid(5006)), (pg_temp.uid(5009));
update moderacion.pagos_config set proveedor = 'simulado';

select is((select string_agg(id || ':' || public::text || ':' || allowed_mime_types::text, ' ' order by id)
  from storage.buckets where id in ('qr-cobro', 'revision-qr')),
  'qr-cobro:false:{image/jpeg} revision-qr:false:{image/jpeg}', 'buckets privados, solo JPG');
select ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'qr_vendedor'), 'realtime');
create function pg_temp.intento(ruta text, contenido text, vence date, otra boolean, sin_monto boolean) returns text language sql
as $$ select pg_temp.cod(public.cargar_qr_cobro(ruta, contenido, vence, otra, sin_monto)) $$;
set local role authenticated;

-- Carga: cada rechazo.
select pg_temp.como(5001);
select pg_temp.subir('qr-cobro', pg_temp.img(5001, 1));
select is(pg_temp.intento(pg_temp.img(5001,1), 'QR-A', pg_temp.hoy() + 730, false, false), 'FALTA_CONFIRMAR', 'sin confirmar que no tiene monto');
select is(pg_temp.intento(pg_temp.img(5001,1), 'QR-A', pg_temp.hoy() + 20, false, true), 'VENCIMIENTO_INVALIDO', 'vence antes de un mes');
select is(pg_temp.intento(pg_temp.img(5001,1), 'QR-A', (pg_temp.hoy() + interval '2 years 2 months')::date, false, true), 'VENCIMIENTO_INVALIDO', 'más de 2 años');
select is(pg_temp.intento(pg_temp.img(5001,1), 'QR-A', null, false, true), 'VENCIMIENTO_INVALIDO', 'sin fecha');
select is(pg_temp.intento(pg_temp.img(5001,1), '   ', pg_temp.hoy() + 730, false, true), 'QR_ILEGIBLE', 'sin contenido');
select is(pg_temp.intento(pg_temp.img(5001,1), 'QR-A', pg_temp.hoy() + 730, null, true), 'FALTA_TITULARIDAD', 'sin decir de quién es');
select is(pg_temp.intento(pg_temp.img(5001,99), 'QR-A', pg_temp.hoy() + 730, false, true), 'IMAGEN_INVALIDA', 'la imagen tiene que existir');
select is(pg_temp.intento(pg_temp.img(5007,1), 'QR-A', pg_temp.hoy() + 730, false, true), 'IMAGEN_INVALIDA', 'y ser propia');
select throws_ok($$select pg_temp.subir('qr-cobro', pg_temp.img(5007,2))$$, '42501', null, 'no sube a la carpeta de otro');
select throws_ok($$select pg_temp.subir('revision-qr', pg_temp.foto(5007,8001))$$, '42501', null, 'ni fotos');
select pg_temp.como(5011);
select throws_ok($$select pg_temp.subir('qr-cobro', pg_temp.img(5011,3))$$, '42501', null, 'sin celular verificado no sube');
select is(pg_temp.intento(pg_temp.img(5011,3), 'QR-Z', pg_temp.hoy() + 730, false, true), 'NO_VERIFICADO', 'ni carga');
select pg_temp.como(null);
select is(pg_temp.intento(pg_temp.img(5001,1), 'QR-A', pg_temp.hoy() + 730, false, true), 'SIN_SESION', 'sin sesión');
select pg_temp.suspender(5001);
select pg_temp.como(5001);
select is(pg_temp.intento(pg_temp.img(5001,1), 'QR-A', pg_temp.hoy() + 730, false, true), 'CUENTA_RESTRINGIDA', 'suspendida no carga');
select throws_ok($$select pg_temp.subir('qr-cobro', pg_temp.img(5001,4))$$, '42501', null, 'ni sube');
select pg_temp.suspender(5001, false);

-- Antes de cargar: el dinero espera.
select pg_temp.vender(1, 5001);
select is(pg_temp.cobro(1), 'por_pagar', 'sin QR el dinero espera');
select is(pg_temp.mio(5001) #>> '{espera}', 'sin_qr', 'y dice por qué');
select is((pg_temp.mio(5001) ->> 'esperando')::numeric, 93::numeric, 'cuánto espera');

-- QR propio.
select is(pg_temp.cargar(5001, 1, 'QR-A'), 'en_revision', 'propio: a comprobar el nombre');
select is(pg_temp.cargar(5001, 1, 'QR-A'), 'en_revision', 'repetir no hace nada');
select is((select count(*) from public.qr_vendedor), 1::bigint, 'una sola fila');
select is((select revision_vence_en - enviado_en from public.qr_vendedor where id = pg_temp.q(1)), interval '24 hours', 'plazo de 24 horas');
select is(pg_temp.mio(5001) #>> '{espera}', 'en_revision', 'en revisión');
select throws_ok('select contenido from public.qr_vendedor', '42501', null, 'el contenido no se lee de la tabla');
select throws_ok($$update public.qr_vendedor set estado = 'aprobado'$$, '42501', null, 'sin escrituras directas');
select throws_ok('delete from public.qr_vendedor', '42501', null, 'ni borrado');
select throws_ok($$insert into public.qr_vendedor(vendedor_id, imagen_path, contenido, vence_en, de_otra_persona) values (pg_temp.uid(5001), 'x', 'x', now(), false)$$, '42501', null, 'ni alta');
select is((select count(*) from storage.objects where bucket_id = 'qr-cobro'), 1::bigint, 've su imagen');
select pg_temp.como(5002);
select is((select count(*) from public.qr_vendedor), 0::bigint, 'quien compra no ve el QR');
select is((select count(*) from storage.objects where bucket_id = 'qr-cobro'), 0::bigint, 'ni la imagen');
select pg_temp.como(5005);
select is((select count(*) from public.qr_vendedor), 0::bigint, 'un tercero tampoco');
select is(pg_temp.cancelar(5005, 1), 'QR_NO_ENCONTRADO', 'ni lo cancela');
select is(pg_temp.aprobar(1, null, 5005), 'NO_AUTORIZADO', 'ni aprueba');
select is(pg_temp.rechazar(1, 'No.', 5005), 'NO_AUTORIZADO', 'ni rechaza');
select is(pg_temp.baja(1, 'No.', 5005), 'NO_AUTORIZADO', 'ni da de baja');
select is(pg_temp.cod(public.qr_por_comprobar()), 'NO_AUTORIZADO', 'ni ve el panel');
set local role anon;
select throws_ok('select * from public.qr_vendedor', '42501', null, 'anon no lee');
select throws_ok('select public.mi_qr_cobro()', '42501', null, 'ni llama');
set local role authenticated;

-- Un QR, un solo vendedor.
select is(pg_temp.cargar(5007, 11, 'QR-A'), 'QR_NO_DISPONIBLE', 'no el mismo contenido');
select is(pg_temp.cargar(5007, 11, '  QR-A  '), 'QR_NO_DISPONIBLE', 'ni con espacios');
select is((select count(*) from public.qr_vendedor), 0::bigint, 'el rechazado no deja fila');

-- Panel y aprobación del propio.
select pg_temp.como(5006);
select is((select x->>'vendedor_nombre' || ':' || (x->>'de_otra_persona') || ':' || (x->>'contenido') || ':' || (x->>'retenido')
  from jsonb_array_elements(public.qr_por_comprobar()->'qrs') x), 'Nombre Apellido:false:QR-A:93.00', 'datos del panel');
select ok((select count(*) = 1 from storage.objects where bucket_id = 'qr-cobro' and name = pg_temp.img(5001,1)), 'quien administra ve la imagen');
select is(pg_temp.cod(public.aprobar_qr_cobro(pg_temp.q(1))), 'FALTAN_CONTROLES', 'hay que comprobar el nombre');
select is(pg_temp.cod(public.aprobar_qr_cobro(pg_temp.q(1), true)), 'aprobado', 'propio: alcanza con el nombre');
select is(pg_temp.cobro(1), 'pagado:7001', 'al aprobar sale el pago que esperaba');
select is(pg_temp.aprobar(1), 'aprobado', 'repetir no hace nada');
select is(pg_temp.rechazar(1), 'QR_NO_PENDIENTE', 'ya no se rechaza');
select is(pg_temp.cron(), 0, 'no se paga dos veces');
select is(pg_temp.mio(5001) #>> '{espera}', null, 'nada espera');
select pg_temp.vender(2, 5001);
select is(pg_temp.cobro(2), 'pagado:7001', 'con QR vigente sale al liberar');
reset role;
select ok((select pagado_en is not null from public.cobros where orden_id = pg_temp.o(2)), 'con fecha de pago');
select is((select actor_id::text || accion from moderacion.eventos where objetivo_tipo = 'qr'), pg_temp.uid(5006) || 'qr_aprobado', 'queda quién decidió');
set local role authenticated;
-- Quien administra no revisa su propio QR.
select is(pg_temp.cargar(5006, 61, 'QR-ADMIN'), 'en_revision', 'quien administra carga');
select is(pg_temp.aprobar(61), 'NO_AUTORIZADO', 'no se aprueba a sí');
select is(pg_temp.rechazar(61), 'NO_AUTORIZADO', 'ni se rechaza');
reset role;
update moderacion.administradores set niveles = '{pagos}' where usuario_id = pg_temp.uid(5009);
set local role authenticated;
select is(pg_temp.aprobar(61, null, 5009), 'NO_AUTORIZADO', 'Pagos y soporte no revisa a alguien del equipo');
reset role;
update moderacion.administradores set niveles = '{dueno}' where usuario_id = pg_temp.uid(5009);
set local role authenticated;
select is(pg_temp.aprobar(61, null, 5009), 'aprobado', 'el Dueño sí');
set local role authenticated;
select pg_temp.como(5006);
select is(pg_temp.baja(61), 'NO_AUTORIZADO', 'ni se da de baja');

-- QR de otra persona.
select is(pg_temp.cargar(5007, 12, 'QR-ROSA', true), 'faltan_fotos', 'ajeno: faltan las fotos');
select pg_temp.como(5006);
select is(jsonb_array_length(public.qr_por_comprobar()->'qrs'), 0, 'todavía no está para revisar');
select is(pg_temp.aprobar(12, '1234567'), 'QR_NO_PENDIENTE', 'ni se aprueba');
select pg_temp.como(5007);
select is(pg_temp.cod(public.enviar_fotos_qr(pg_temp.q(12), 'Rosa Vargas', (pg_temp.seis(5007, 8100))[1:5])), 'FOTO_INVALIDA', 'son seis');
select is(pg_temp.cod(public.enviar_fotos_qr(pg_temp.q(12), 'Rosa Vargas', (pg_temp.seis(5007, 8100))[1:5] || pg_temp.foto(5007, 8101))), 'FOTO_INVALIDA', 'distintas');
select is(pg_temp.cod(public.enviar_fotos_qr(pg_temp.q(12), 'Rosa Vargas', (pg_temp.seis(5007, 8100))[1:5] || pg_temp.foto(5007, 8999))), 'FOTO_INVALIDA', 'que existan');
select is(pg_temp.enviar(5007, 12, 8100, 'Rosa'), 'TITULAR_INVALIDO', 'nombre completo');
select is(pg_temp.enviar(5001, 12, 8150), 'QR_NO_ENCONTRADO', 'no en el QR de otro');
select is(pg_temp.enviar(5001, 1, 8150), 'QR_NO_PENDIENTE', 'un propio no lleva fotos');
select is(pg_temp.enviar(5007, 12, 8100), 'en_revision', 'a revisión');
select is(pg_temp.enviar(5007, 12, 8100), 'en_revision', 'repetir no hace nada');
select is(pg_temp.mio(5007) #>> '{nuevo,fotos_borradas}', 'false', 'todavía no se borraron');
select is(pg_temp.visibles(5007), 0, 'quien vende no las vuelve a leer');
select is(pg_temp.visibles(5002), 0, 'quien compra no');
select is(pg_temp.visibles(5006), 0, 'quien administra, sin abrirlas, tampoco');
select pg_temp.como(5006);
select is((select (x->>'titular_nombre') || ':' || (x ? 'fotos')::text from jsonb_array_elements(public.qr_por_comprobar()->'qrs') x),
  'Rosa Vargas:false', 'el panel no da fotos');
select pg_temp.como(5005);
select is(pg_temp.cod(public.abrir_foto_qr(pg_temp.q(12), 'titular', 'frente')), 'NO_AUTORIZADO', 'un tercero no abre');
select pg_temp.como(5009);
select is(pg_temp.cod(public.abrir_foto_qr(pg_temp.q(12), 'titular', 'frente')), 'NO_AUTORIZADO', 'quien es titular no revisa');
select is(pg_temp.aprobar(12, '1234567', 5009), 'NO_AUTORIZADO', 'ni aprueba');
select pg_temp.como(5006);
select is(pg_temp.cod(public.abrir_foto_qr(pg_temp.q(12), 'otro', 'frente')), 'FOTO_NO_DISPONIBLE', 'foto que no existe');
select is(public.abrir_foto_qr(pg_temp.q(12), 'titular', 'con_carnet')->>'path', pg_temp.foto(5007, 8106), 'abre una');
select is(pg_temp.visibles(5006), 1, 'lee solo esa');
select is(public.puede_ver_foto_qr(pg_temp.foto(5007, 8106)), true, 'con acceso');
select pg_temp.como(5009);
select is(public.puede_ver_foto_qr(pg_temp.foto(5007, 8106)), false, 'el acceso es de quien la abrió');
reset role;
select is((select admin_id::text || ':' || path || ':' || (vence_en - abierta_en) from moderacion.qr_aperturas),
  pg_temp.uid(5006) || ':' || pg_temp.foto(5007, 8106) || ':00:05:00', 'queda quién abrió cuál y cuándo');
update moderacion.qr_aperturas set vence_en = clock_timestamp() - interval '1 microsecond';
set local role authenticated;
select is(pg_temp.visibles(5006), 0, 'el acceso vence');

-- Controles y carnet.
select pg_temp.como(5006);
select is(pg_temp.cod(public.aprobar_qr_cobro(pg_temp.q(12), true, true, true, false, '1234567')), 'FALTAN_CONTROLES', 'los cuatro');
select is(pg_temp.aprobar(12, '1234567'), 'FALTA_VER_FOTOS', 'no se aprueba sin abrir las seis');
select pg_temp.abrir_todas(12);
select is(pg_temp.aprobar(12, null), 'CARNET_INVALIDO', 'con el número de carnet');
select is(pg_temp.aprobar(12, 'abc'), 'CARNET_INVALIDO', 'que parezca un carnet');
select is(pg_temp.aprobar(12, '1234567 SC'), 'aprobado', 'aprobado');
select is(pg_temp.visibles(5006), 0, 'decidido: ya no se leen');
select is(pg_temp.cod(public.abrir_foto_qr(pg_temp.q(12), 'titular', 'frente')), 'FOTO_NO_DISPONIBLE', 'ni se abren');
select throws_ok('select * from moderacion.qr_titulares', '42501', null, 'la huella no se lee');
select throws_ok('select * from moderacion.qr_clave', '42501', null, 'ni la clave');
reset role;
select ok((select huella not like '%1234567%' and length(huella) = 64 from moderacion.qr_titulares), 'solo una huella');
select is((select count(*) from moderacion.eventos where motivo like '%1234567%'), 0::bigint, 'el número no queda en el registro');
select is((select count(*) from public.qr_vendedor q where q::text like '%1234567%'), 0::bigint, 'ni en el QR');
set local role authenticated;

-- Borrado de las fotos por la API.
select is(pg_temp.pendientes_borrar(), 6, 'las seis quedan para borrar');
select throws_ok('select public.fotos_qr_para_borrar(10)', '42501', null, 'solo service_role');
select throws_ok($$select public.confirmar_fotos_qr_borradas('{}')$$, '42501', null, 'solo service_role confirma');
reset role;
set local role service_role;
select is((public.confirmar_fotos_qr_borradas(array[pg_temp.foto(5007,8101)])->>'borradas')::int, 0, 'si existe no se acepta');
reset role;
select pg_temp.borrar_objeto(pg_temp.foto(5007, 8100 + f)) from generate_series(1,5) f;
set local role service_role;
select is((public.confirmar_fotos_qr_borradas(array(select pg_temp.foto(5007, 8100 + f) from generate_series(1,6) f))->>'borradas')::int, 5, 'confirma las borradas');
select is((select fotos_borradas_en from public.qr_vendedor where id = pg_temp.q(12)), null, 'falta una');
reset role;
select pg_temp.borrar_objeto(pg_temp.foto(5007, 8106));
set local role service_role;
select is((public.confirmar_fotos_qr_borradas(array[pg_temp.foto(5007,8106)])->>'borradas')::int, 1, 'la última');
reset role;
set local role authenticated;
select is(pg_temp.mio(5007) #>> '{vigente,fotos_borradas}', 'true', 've que ya se borraron');
select pg_temp.como(5007);
select throws_ok($$select pg_temp.subir('revision-qr', pg_temp.foto(5007,8101))$$, '42501', null, 'una ruta usada no se vuelve a subir');

-- Titular: un solo vendedor, con el número escrito de otra forma.
select is(pg_temp.cargar(5008, 13, 'QR-ROSA-2', true), 'faltan_fotos', 'otra persona con otro QR de la titular');
select is(pg_temp.enviar(5008, 13, 8200), 'en_revision', 'manda fotos');
select pg_temp.abrir_todas(13, 5009);
select is(pg_temp.aprobar(13, '1.234.567'), 'FALTA_VER_FOTOS', 'que las abra otra persona no cuenta');
select pg_temp.abrir_todas(13);
select is(pg_temp.aprobar(13, '1.234.567'), 'TITULAR_NO_DISPONIBLE', 'ya cobra por otra cuenta');
select is(pg_temp.qe(13), 'en_revision', 'queda pendiente');

-- Rechazo, reenvío y rechazos previos.
select pg_temp.vender(3, 5008);
select is(pg_temp.rechazar(13, '   '), 'MOTIVO_OBLIGATORIO', 'motivo obligatorio');
select is(pg_temp.rechazar(13), 'rechazado', 'rechaza');
select is(pg_temp.rechazar(13), 'rechazado', 'repetir no suma');
select is(pg_temp.aprobar(13, '7654321'), 'QR_NO_PENDIENTE', 'rechazado no se aprueba');
select is(pg_temp.mio(5008) #>> '{nuevo,motivo}', 'No se lee el papel.', 've el motivo');
select is(pg_temp.mio(5008) #>> '{espera}', 'rechazado', 'y por qué espera');
select is(pg_temp.cobro(3), 'por_pagar', 'el dinero no se pierde');
select is(pg_temp.pendientes_borrar(), 6, 'al rechazar también se borran');
select is(pg_temp.enviar(5008, 13, 8200), 'FOTO_INVALIDA', 'las fotos viejas no sirven');
select is(pg_temp.enviar(5008, 13, 8300), 'en_revision', 'manda fotos nuevas');
select pg_temp.como(5006);
select is((select (x->>'rechazos_previos')::int from jsonb_array_elements(public.qr_por_comprobar()->'qrs') x), 1, 'rechazos previos');

-- Reemplazar el pendiente descarta sus fotos.
select is(pg_temp.cargar(5008, 14, 'QR-C'), 'en_revision', 'carga otro');
select is(pg_temp.qe(13), 'cancelado', 'reemplaza el pendiente');
select is(pg_temp.pendientes_borrar(), 12, 'y sus fotos quedan para borrar');
select is(pg_temp.aprobar(13, '7654321'), 'QR_NO_PENDIENTE', 'el viejo ya no se aprueba');
select is(pg_temp.enviar(5008, 13, 8400), 'QR_NO_PENDIENTE', 'ni recibe fotos');

-- Subidas sin usar.
select pg_temp.como(5008);
select pg_temp.subir('revision-qr', pg_temp.foto(5008, 8999));
select is(pg_temp.pendientes_borrar(), 12, 'una sin usar y reciente todavía no');
select pg_temp.envejecer(pg_temp.foto(5008, 8999));
select is(pg_temp.pendientes_borrar(), 13, 'a las 24 horas sí');

-- Cambio de QR: el nuevo rige 24 horas después de aprobado.
select is(pg_temp.cargar(5001, 21, 'QR-A2'), 'en_revision', 'carga el cambio');
select is(pg_temp.mio(5001) #>> '{espera}', null, 'mientras tanto cobra en el anterior');
select is(pg_temp.aprobar(21), 'aprobado', 'aprueban el cambio');
reset role;
select is((select rige_desde - aprobado_en from public.qr_vendedor where id = pg_temp.q(21)), interval '24 hours', 'rige en 24 horas');
select is((select rige_desde - aprobado_en from public.qr_vendedor where id = pg_temp.q(1)), interval '0', 'el primero rigió al aprobarse');
set local role authenticated;
select is((pg_temp.mio(5001) #>> '{vigente,qr_id}')::uuid, pg_temp.q(1), 've el vigente');
select is((pg_temp.mio(5001) #>> '{nuevo,qr_id}')::uuid, pg_temp.q(21), 'y el que viene');
select pg_temp.vender(4, 5001);
select is(pg_temp.cobro(4), 'pagado:7001', 'se sigue usando el anterior');
select is(pg_temp.cancelar(5001, 1), 'QR_EN_USO', 'el vigente no se cancela');
select is(pg_temp.cancelar(5001, 21), 'cancelado', 'cancela el cambio');
select is(pg_temp.cancelar(5001, 21), 'cancelado', 'repetir no hace nada');
select pg_temp.regir(21);
select pg_temp.vender(5, 5001);
select is(pg_temp.cobro(5), 'pagado:7001', 'cancelado no rige nunca');
-- Otro cambio, y el anterior vence antes de que rija.
select is(pg_temp.cargar(5001, 22, 'QR-A3'), 'en_revision', 'otro cambio');
select is(pg_temp.aprobar(22), 'aprobado', 'aprobado');
select pg_temp.vence(1, -1);
select pg_temp.vender(6, 5001);
select is(pg_temp.cobro(6), 'por_pagar', 'anterior vencido: espera');
select is(pg_temp.mio(5001) #>> '{espera}', 'por_regir', 'por regir');
select is(pg_temp.cron(), 0, 'el cron no adelanta nada');
select pg_temp.regir(22);
select is(pg_temp.cron(), 1, 'cuando rige, el cron paga');
select is(pg_temp.cobro(6), 'pagado:7022', 'al nuevo');
select is(pg_temp.cron(), 0, 'una sola vez');
-- Cargar otro reemplaza al que esperaba regir.
select is(pg_temp.cargar(5001, 23, 'QR-A4'), 'en_revision', 'cambio');
select is(pg_temp.aprobar(23), 'aprobado', 'aprobado');
select is(pg_temp.cargar(5001, 24, 'QR-A5'), 'en_revision', 'otro antes de que rija');
select is(pg_temp.qe(23), 'cancelado', 'el que esperaba se reemplaza');

-- Vencimiento.
select pg_temp.vence(22, 20);
select is(pg_temp.mio(5001) #>> '{vigente,por_vencer}', 'true', 'por vencer');
select pg_temp.vence(22, 60);
select is(pg_temp.mio(5001) #>> '{vigente,por_vencer}', 'false', 'todavía no');
select pg_temp.vence(22, 0);
select is(pg_temp.mio(5001) #>> '{vigente,vencido}', 'true', 'el día que vence ya no recibe');
select pg_temp.vence(24, 0);
select is(pg_temp.aprobar(24), 'QR_VENCIDO', 'uno vencido no se aprueba');
select pg_temp.vence(24, 700);
select is(pg_temp.rechazar(24), 'rechazado', 'rechazado');
select pg_temp.vender(7, 5001);
select is(pg_temp.cobro(7), 'por_pagar', 'vencido no recibe');
select is(pg_temp.cron(), 0, 'ni por el cron');
select is(pg_temp.mio(5001) #>> '{espera}', 'rechazado', 'lo que falta es el nuevo');
select is(pg_temp.cargar(5001, 25, 'QR-A6'), 'en_revision', 'carga uno nuevo');
select is(pg_temp.aprobar(25), 'aprobado', 'sin vigente rige al aprobarse');
select is(pg_temp.cobro(7), 'pagado:7025', 'y sale lo que esperaba');

-- Baja por pedido del titular.
select is(pg_temp.baja(25, ''), 'MOTIVO_OBLIGATORIO', 'con motivo');
select is(pg_temp.baja(25), 'dado_de_baja', 'baja');
select is(pg_temp.baja(25), 'dado_de_baja', 'repetir no hace nada');
select pg_temp.vender(8, 5001);
select is(pg_temp.cobro(8), 'por_pagar', 'no recibe más, ni reviven los anteriores');
select is(pg_temp.mio(5001) #>> '{vigente}', null, 'sin QR vigente');
select is(pg_temp.mio(5001) #>> '{nuevo,motivo}', 'Lo pidió el titular.', 've el motivo');
select is(pg_temp.cargar(5001, 26, 'QR-A6'), 'QR_NO_DISPONIBLE', 'el dado de baja no vuelve');
select is(pg_temp.cargar(5001, 27, 'QR-A7'), 'en_revision', 'otro sí');
select is(pg_temp.aprobar(27), 'aprobado', 'aprobado');
select is(pg_temp.cobro(8), 'pagado:7027', 'el dinero llega al nuevo');

-- Proveedor apagado y cuenta suspendida.
select pg_temp.vender(9, 5012);
select is(pg_temp.cobro(9), 'por_pagar', 'sin QR espera');
select is(pg_temp.cargar(5012, 40, 'QR-P'), 'en_revision', 'carga');
reset role;
update moderacion.pagos_config set proveedor = null;
set local role authenticated;
select is(pg_temp.aprobar(40), 'aprobado', 'se aprueba igual');
select is(pg_temp.mio(5012) #>> '{espera}', 'pagos_apagados', 'apagado');
select is(pg_temp.cron(), 0, 'apagado no paga');
reset role;
update moderacion.pagos_config set proveedor = 'simulado';
set local role authenticated;
select pg_temp.suspender(5012);
select is(pg_temp.cron(), 0, 'suspendida no cobra');
select pg_temp.suspender(5012, false);
select is(pg_temp.cron(), 1, 'reactivada cobra');
select is(pg_temp.cargar(5010, 31, 'QR-S'), 'en_revision', 'otra cuenta carga');
select pg_temp.suspender(5010);
select is(pg_temp.aprobar(31), 'CUENTA_SUSPENDIDA', 'suspendida no se aprueba');
select is(pg_temp.cargar(5012, 32, 'QR-S'), 'QR_NO_DISPONIBLE', 'ni sirve lo que usó una suspendida');
select pg_temp.suspender(5007);
select is(pg_temp.cargar(5012, 33, 'QR-ROSA'), 'QR_NO_DISPONIBLE', 'aprobado de una suspendida');
select pg_temp.suspender(5007, false);

-- faltan_fotos no reserva, pero al enviar se comprueba.
select is(pg_temp.cargar(5012, 34, 'QR-DOS', true), 'faltan_fotos', 'sin fotos no reserva');
select is(pg_temp.cargar(5008, 35, 'QR-DOS'), 'en_revision', 'otra cuenta lo carga');
select is(pg_temp.enviar(5012, 34, 8500, 'Juan Perez'), 'QR_NO_DISPONIBLE', 'al enviar ya no pasa');
select is(pg_temp.cancelar(5012, 34), 'cancelado', 'cancela el que no terminó');

-- Dar de baja el nuevo que ya rige no revive el anterior.
select is(pg_temp.cargar(5012, 41, 'QR-P2'), 'en_revision', 'cambio');
select is(pg_temp.aprobar(41), 'aprobado', 'aprobado');
select pg_temp.regir(41);
select is(pg_temp.baja(41), 'dado_de_baja', 'baja del que rige');
select pg_temp.vender(10, 5012);
select is(pg_temp.cobro(10), 'por_pagar', 'el anterior no vuelve');

-- Funciones internas.
select pg_temp.como(5001);
select throws_ok('select moderacion.pagar_cobro(pg_temp.o(1))', '42501', null, 'pago interno');
select throws_ok('select public.pagar_cobros_pendientes()', '42501', null, 'el cron no es para usuarios');
select pg_temp.suspender(5001);
select is((select count(*) from public.qr_vendedor), 0::bigint, 'suspendida no lee su QR');
select is((select count(*) from storage.objects where bucket_id = 'qr-cobro'), 0::bigint, 'ni la imagen');

select * from finish();
rollback;
