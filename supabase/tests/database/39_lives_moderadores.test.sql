-- Moderadores: contrato de RPC, permisos por live y proyecciones de datos.
begin;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims', case when n is null then '{}' else
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)) end, true) $$;
create function pg_temp.rpc(q text) returns jsonb language plpgsql as $$
declare r jsonb;
begin execute q into r; return r;
exception when undefined_function or undefined_table or undefined_column then return jsonb_build_object('sqlstate', sqlstate);
end $$;
create function pg_temp.codigo(q text) returns text language sql as $$
  select coalesce(r->>'codigo', r->>'sqlstate', r->>'ok') from pg_temp.rpc(q) r;
$$;
create function pg_temp.error(c text, m text) returns jsonb language sql
as $$ select jsonb_build_object('ok', false, 'codigo', c, 'error', m) $$;
create function pg_temp.foto(n int) returns text language sql as $$
  select pg_temp.uid(n)::text || '/bbbbbbbb-0000-0000-0000-000000000001.jpg';
$$;
create temp table pruebas_lives(k text primary key, v text);
grant select, insert on pruebas_lives to authenticated, anon;
create function pg_temp.dato(k text) returns text language sql
as $$ select v from pruebas_lives where pruebas_lives.k = $1 $$;
create function pg_temp.guardar(k text, v text) returns void language sql
as $$ insert into pruebas_lives values ($1, $2) $$;
create function pg_temp.invitar(l int, c boolean, p boolean, v boolean, nota text default null) returns jsonb language sql as $$
  select pg_temp.rpc(format('select public.crear_invitacion_live(%L::uuid,%L::bool,%L::bool,%L::bool,%L)', pg_temp.uid(l),c,p,v,nota));
$$;
create function pg_temp.aceptar(k text) returns jsonb language sql as $$
  select pg_temp.rpc(format('select public.aceptar_invitacion_live(%L::text,null::uuid)', pg_temp.dato(k)));
$$;
create function pg_temp.carga(n int, foto text, mostrar boolean) returns jsonb language sql as $$
  select pg_temp.rpc(format('select public.crear_producto_live(pg_temp.uid(3930),pg_temp.uid(%s),%L,50,%L,%L,%L,%L::boolean)',
    n,'Florero nuevo','buen_estado',foto,'Una descripción válida.',mostrar));
$$;
create function pg_temp.item(k text) returns uuid language sql as $$ select pg_temp.dato(k)::uuid $$;

insert into auth.users(id, phone_confirmed_at)
select pg_temp.uid(n), case when n <> 3906 then now() end from generate_series(3901,3913) n;
insert into public.usuarios(id, telefono, nombre_completo)
select pg_temp.uid(n), '7390' || n, 'Nombre ' || n from generate_series(3901,3912) n;
insert into public.lives(id,vendedor_id,titulo) values
  (pg_temp.uid(3929),pg_temp.uid(3901),'Live anterior'), (pg_temp.uid(3931),pg_temp.uid(3908),'Otro live');
insert into public.productos(id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base)
select pg_temp.uid(n),pg_temp.uid(case when n=3924 then 3908 else 3901 end),'otros','otros-otros','Producto ' || n,
  'Descripción original.','buen_estado',(case when n=3925 then 'vendido_externamente' else 'borrador' end)::public.estado_producto,50
from generate_series(3921,3925) n;
insert into storage.objects(bucket_id,name) values
  ('fotos-productos',pg_temp.foto(3901)),('fotos-productos',pg_temp.foto(3907)),('fotos-productos',pg_temp.foto(3908));

set local role authenticated;
select pg_temp.como(3901);
select is(pg_temp.invitar(3929,false,false,false),pg_temp.error('PERMISOS_REQUERIDOS','Elegí al menos un permiso.'),'no se invita sin permisos');
select is(pg_temp.invitar(3929,true,false,false,repeat('ñ',61))->>'codigo','NOTA_INVALIDA','máximo 60 caracteres');
select is(pg_temp.rpc('select to_jsonb(count(*)) from public.live_invitaciones'), '0'::jsonb,'los rechazos no crean invitaciones');
select pg_temp.guardar('previo',(pg_temp.invitar(3929,true,false,true,repeat('ñ',60)))->>'token');
select pg_temp.guardar('previo_vendido',(pg_temp.invitar(3929,false,false,true))->>'token');
select is(length(pg_temp.dato('previo')),32,'token de 128 bits de origen aleatorio (hex)');
select ok(pg_temp.dato('previo') ~ '^[0-9a-f]{32}$' and pg_temp.dato('previo') <> pg_temp.dato('previo_vendido'),'token opaco e independiente');
select is(pg_temp.rpc(format('select to_jsonb(nota) from public.live_invitaciones where token=%L',pg_temp.dato('previo'))),to_jsonb(repeat('ñ',60)),'el vendedor ve su nota de 60 caracteres y puede recuperar el enlace');
select pg_temp.como(3902);
select is(pg_temp.aceptar('previo')->>'ok','true','acepta la ayuda por enlace en preparación');
select pg_temp.como(3903);
select is(pg_temp.aceptar('previo_vendido')->>'ok','true','solo vendido es un conjunto válido');
select pg_temp.como(3901);
select public.finalizar_live(pg_temp.uid(3929));
reset role;
insert into public.lives(id,vendedor_id,titulo) values (pg_temp.uid(3930),pg_temp.uid(3901),'Live actual');
set local role authenticated;
select pg_temp.como(3901);
select pg_temp.guardar('chat',(pg_temp.invitar(3930,true,false,false,'Nota privada'))->>'token');
select pg_temp.guardar('producto',(pg_temp.invitar(3930,false,true,false))->>'token');
select pg_temp.guardar('ambos',(pg_temp.invitar(3930,true,true,true))->>'token');
select pg_temp.guardar('baja',(pg_temp.invitar(3930,false,true,false))->>'token');
select pg_temp.guardar('anulada',(pg_temp.invitar(3930,true,false,false))->>'token');
select pg_temp.guardar('fin',(pg_temp.invitar(3930,true,false,false))->>'token');
select pg_temp.guardar('extra',(pg_temp.invitar(3930,true,false,false))->>'token');
select pg_temp.guardar('cancelar_id',(pg_temp.rpc(format('select to_jsonb(id) from public.live_invitaciones where token=%L',pg_temp.dato('anulada'))))#>>'{}');
select is(pg_temp.codigo('select public.anular_invitacion_live(pg_temp.item(''cancelar_id''))'),'true','el dueño anula el enlace');
select is(pg_temp.aceptar('chat')->>'codigo','MODERADOR_ES_VENDEDOR','el vendedor no puede aceptar');
select pg_temp.guardar('item1',public.agregar_producto_live(pg_temp.uid(3930),pg_temp.uid(3921),50)->>'live_producto_id');
select pg_temp.guardar('item2',public.agregar_producto_live(pg_temp.uid(3930),pg_temp.uid(3922),50)->>'live_producto_id');
select is(pg_temp.codigo('select public.volver_a_sumar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3907))'),'MODERADOR_SIN_HISTORIAL','no se dirige una invitación a alguien sin historial');
select is(pg_temp.codigo('select public.volver_a_sumar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3903))'),'PERMISOS_REQUERIDOS','si solo tenía vendido, no hay permiso para copiar');
select pg_temp.guardar('dir_id',pg_temp.rpc('select public.volver_a_sumar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3902))')->>'invitacion_id');
select pg_temp.guardar('dir_rechazar',pg_temp.rpc('select public.volver_a_sumar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3903),false,true,false,''Solo vendedor'')')->>'invitacion_id');
select is(pg_temp.rpc('select to_jsonb(puede_vendido) from public.live_invitaciones where id=pg_temp.item(''dir_id'')'),'false'::jsonb,'volver a sumar no copia vendido aunque la última vez lo tuvo');
select is(pg_temp.rpc(format('select to_jsonb(public.listar_exmoderadores_live(pg_temp.uid(3930))->''personas'' @> %L::jsonb)',
  jsonb_build_array(jsonb_build_object('usuario_id',pg_temp.uid(3903),'nombre','Nombre 3.','puede_chat',false,'puede_productos',false,'puede_vendido',true)))),
  'true'::jsonb,'historial devuelve la persona y los permisos anteriores, incluido vendido');
select is(pg_temp.codigo('select public.cambiar_permisos_invitacion_live(pg_temp.item(''dir_id''),false,true,true)'),'true','el vendedor edita los permisos de la invitación dirigida pendiente');
select is(pg_temp.codigo('select public.cambiar_permisos_invitacion_live(pg_temp.item(''cancelar_id''),true,true,true)'),'INVITACION_NO_ENCONTRADA','no se cambian los permisos de un enlace');

set local role anon;
select pg_temp.como(null);
select is(pg_temp.rpc(format('select public.ver_invitacion_live(%L)',pg_temp.dato('chat'))),
  '{"ok":true,"vendedor_nombre":"Nombre 3.","live_titulo":"Live actual","live_estado":"preparando","estado":"pendiente","puede_chat":true,"puede_productos":false,"puede_vendido":false}'::jsonb,'enlace sin sesión: solo muestra la proyección aprobada, sin nota ni token');
select is(pg_temp.codigo('select public.ver_invitacion_live(''ffffffffffffffffffffffffffffffff'')'),'INVITACION_NO_ENCONTRADA','token inventado');
select throws_ok($$select * from public.live_invitaciones$$,'42501',null,'anon no enumera invitaciones');
select throws_ok($$select * from public.live_moderadores$$,'42501',null,'anon no enumera moderadores');
select throws_ok($$select public.aceptar_invitacion_live('foo',null)$$,'42501',null,'anon no acepta');
select throws_ok($$select public.listar_catalogo_moderacion_live(pg_temp.uid(3930))$$,'42501',null,'anon no lee catálogo privado');

set local role authenticated;
select is(pg_temp.aceptar('chat')->>'codigo','SIN_SESION','sin identidad no puede aceptar');
select pg_temp.como(3907);
select is(pg_temp.rpc('select to_jsonb(count(*)) from public.live_invitaciones'),'0'::jsonb,'un extraño no ve tokens ni notas');
select is(pg_temp.rpc('select to_jsonb(count(*)) from public.live_moderadores'),'0'::jsonb,'un extraño no enumera moderadores');
select is(pg_temp.rpc('select to_jsonb(count(*)) from public.live_actividad'),'0'::jsonb,'un extraño no lee actividad');
select is(pg_temp.codigo('select public.aceptar_invitacion_live(null,pg_temp.item(''dir_id''))'),'INVITACION_NO_ENCONTRADA','otro no acepta la dirigida');
select is(pg_temp.codigo('select public.rechazar_invitacion_live(pg_temp.item(''dir_rechazar''))'),'INVITACION_NO_ENCONTRADA','otro no rechaza la dirigida');
select is(pg_temp.codigo('select public.anular_invitacion_live(pg_temp.item(''dir_id''))'),'INVITACION_NO_ENCONTRADA','otro no anula');
select is(pg_temp.invitar(3930,true,true,true)->>'codigo','LIVE_NO_ENCONTRADO','otro no invita');
select pg_temp.como(3906);
select is(pg_temp.aceptar('chat')->>'codigo','NO_VERIFICADO','aceptar exige celular confirmado');
select pg_temp.como(3913);
select is(pg_temp.aceptar('chat')->>'codigo','NO_VERIFICADO','aceptar exige un perfil existente');
select pg_temp.como(3903);
select is(pg_temp.rpc('select public.listar_mis_invitaciones_live()->''invitaciones''->0') ?& array['invitacion_id','live_id','live_titulo','vendedor_nombre','puede_productos'],true,'la dirigida propia se ve con los datos necesarios');
select is(pg_temp.rpc('select public.listar_mis_invitaciones_live()->''invitaciones''->0') ?| array['nota','token','destinatario_id'],false,'la invitación dirigida no expone nota, token ni identificador de terceros');
select is(pg_temp.codigo('select public.rechazar_invitacion_live(pg_temp.item(''dir_rechazar''))'),'true','el destinatario rechaza');
select is(pg_temp.rpc('select public.listar_mis_invitaciones_live()->''invitaciones'''),'[]'::jsonb,'la rechazada deja de aparecer');
select is(pg_temp.codigo('select public.aceptar_invitacion_live(null,pg_temp.item(''dir_rechazar''))'),'INVITACION_RECHAZADA','rechazar hace inútil la invitación');
select pg_temp.como(3901);
select pg_temp.guardar('dir_en_paralelo',pg_temp.rpc('select public.volver_a_sumar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3903),false,true,false)')->>'invitacion_id');
select ok(pg_temp.item('dir_en_paralelo') is not null,'hay otra invitación dirigida antes de aceptar el enlace');
select pg_temp.como(3903);
select is(pg_temp.aceptar('chat')->>'ok','true','acepta enlace de chat');
select is(pg_temp.rpc('select public.listar_mis_invitaciones_live()->''invitaciones'''),'[]'::jsonb,'aceptar por enlace retira la dirigida de mis pendientes');
select is(public.aceptar_invitacion_live(p_invitacion_id=>pg_temp.item('dir_en_paralelo')),
  pg_temp.error('INVITACION_ANULADA','Esta invitación fue anulada.'),'la invitación dirigida desplazada ya no se puede aceptar');
select pg_temp.como(3901);
select is((select estado::text from public.live_invitaciones where id=pg_temp.item('dir_en_paralelo')),'anulada','el vendedor ve cerrada la dirigida desplazada');
select is(pg_temp.aceptar('anulada')->>'codigo','INVITACION_ANULADA','anulada no se consume');
select pg_temp.como(3904);
select is(pg_temp.aceptar('chat')->>'codigo','INVITACION_USADA','el enlace ya usado no se puede aceptar por otra persona');
select is(pg_temp.aceptar('producto')->>'ok','true','acepta enlace de productos');
select pg_temp.como(3905);
select is(pg_temp.aceptar('ambos')->>'ok','true','tres permisos para la misma persona');
select pg_temp.como(3908);
select pg_temp.guardar('otro',(pg_temp.invitar(3931,true,true,true))->>'token');
select pg_temp.como(3907);
select is(pg_temp.aceptar('otro')->>'ok','true','moderador de otro live');
select is(pg_temp.codigo('select public.listar_catalogo_moderacion_live(pg_temp.uid(3930))'),'LIVE_NO_ENCONTRADO','permisos en otro live no sirven');
select is(public.editar_producto_live(pg_temp.item('item1'),70,'Descripción editada.') ->>'codigo','PRODUCTO_NO_ENCONTRADO','moderador de otro live no edita');
select is(pg_temp.carga(3921,pg_temp.foto(3907),false),pg_temp.error('LIVE_NO_ENCONTRADO','Live no encontrado.'),
  'carga sin permiso no revela si el ID de un producto está en uso');
select is(pg_temp.carga(3999,pg_temp.foto(3907),false),pg_temp.error('LIVE_NO_ENCONTRADO','Live no encontrado.'),
  'carga sin permiso da el mismo error para un ID libre');
select pg_temp.como(3909);
select is(pg_temp.aceptar('baja')->>'ok','true','un cuarto moderador vigente, sin cupo de dos');
select is(pg_temp.codigo('select public.salir_como_moderador_live(pg_temp.uid(3930))'),'true','el moderador puede salir sin el vendedor');
select is(pg_temp.rpc('select to_jsonb(quitado_en is not null) from public.live_moderadores where live_id=pg_temp.uid(3930)'),'true'::jsonb,'ve su marca de baja por RLS');
select is(pg_temp.aceptar('extra')->>'codigo','INVITACION_ANTERIOR_A_BAJA','una invitación previa no permite recuperar permisos tras una baja');
select is(pg_temp.rpc(format('select public.ver_invitacion_live(%L)->''estado''',pg_temp.dato('extra'))),'"pendiente"'::jsonb,
  'intentar reactivarse con un enlace viejo no consume el enlace');
select pg_temp.como(3901);
select pg_temp.guardar('reactivar',(pg_temp.invitar(3930,true,false,false))->>'token');
select pg_temp.como(3902);
select is(pg_temp.codigo('select public.aceptar_invitacion_live(null,pg_temp.item(''dir_id''))'),'true','acepta la dirigida con los permisos editados');
select is(pg_temp.rpc('select to_jsonb(puede_productos and puede_vendido and not puede_chat) from public.live_moderadores where live_id=pg_temp.uid(3930)'),'true'::jsonb,'persiste la combinación editada');
select is(pg_temp.rpc('select to_jsonb(count(*)) from public.live_moderadores where live_id=pg_temp.uid(3930)'),'1'::jsonb,'el moderador solo ve su fila');
select is(pg_temp.aceptar('extra')->>'codigo','MODERADOR_YA_ACTIVO','un moderador activo no puede reemplazar sus permisos gastando otro enlace');
select throws_ok($$update public.live_moderadores set puede_chat=true$$,'42501',null,'no eleva permisos por DML');
select throws_ok($$insert into public.live_actividad(live_id,accion) values (pg_temp.uid(3930),'falsa')$$,'42501',null,'no escribe el registro directamente');
select throws_ok($$delete from public.live_invitaciones$$,'42501',null,'no elimina invitaciones por DML');
select is(pg_temp.codigo('select public.cambiar_permisos_moderador_live(pg_temp.uid(3930),pg_temp.uid(3902),true,true,true)'),'LIVE_NO_ENCONTRADO','no cambia sus propios permisos por RPC');
select is(pg_temp.codigo('select public.quitar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3905))'),'LIVE_NO_ENCONTRADO','no quita a otro moderador');

select pg_temp.como(3903);
select is(pg_temp.codigo('select public.listar_catalogo_moderacion_live(pg_temp.uid(3930))'),'LIVE_NO_ENCONTRADO','chat no abre el catálogo del vendedor');
select is((select count(*) from public.live_productos where live_id=pg_temp.uid(3930)),0::bigint,'chat no lee la lista en preparación');
select is(public.reordenar_productos_live(pg_temp.uid(3930),'{}')->>'codigo','LIVE_NO_ENCONTRADO','chat no reordena');
select pg_temp.como(3904);
select is((select count(*) from public.live_productos where live_id=pg_temp.uid(3930)),2::bigint,'productos lee la lista en preparación');
select is(pg_temp.rpc('select public.listar_productos_moderacion_live(pg_temp.uid(3930))->''productos''->0->''descripcion''')#>>'{}','Descripción original.','productos lee la descripción en preparación');
select is(pg_temp.rpc('select public.listar_catalogo_moderacion_live(pg_temp.uid(3930))->''productos'''),
  jsonb_build_array(jsonb_build_object('producto_id',pg_temp.uid(3923),'titulo','Producto 3923','precio_base',50.0,'fotos','[]'::jsonb,'puja_mas_alta',null::numeric)),
  'catálogo: solo productos agregables del dueño, sin columnas ajenas al selector');
select is(public.agregar_producto_live(pg_temp.uid(3930),pg_temp.uid(3924),50)->>'codigo','PRODUCTO_NO_ENCONTRADO','no agrega de otro catálogo');
select pg_temp.guardar('item3',public.agregar_producto_live(pg_temp.uid(3930),pg_temp.uid(3923),50)->>'live_producto_id');
select ok(pg_temp.item('item3') is not null,'agrega del catálogo del vendedor');
select is(public.editar_producto_live(pg_temp.item('item1'),70,'corta')->>'codigo','DESCRIPCION_INVALIDA','se conserva la validación de descripción');
select is(public.actualizar_precio_live(pg_temp.item('item1'),0)->>'codigo','PRECIO_INVALIDO','se conserva la validación del precio');
select is((select precio from public.live_productos where id=pg_temp.item('item1')),50::numeric,'los errores no cambian el precio');
select is(public.editar_producto_live(pg_temp.item('item1'),70,'Descripción editada.'),'{"ok":true,"precio":70}'::jsonb,'edita precio y descripción');
select is(public.actualizar_precio_live(pg_temp.item('item1'),65),'{"ok":true,"precio":65}'::jsonb,'edita únicamente el precio por la firma histórica');
select is(public.reordenar_productos_live(pg_temp.uid(3930),array[pg_temp.item('item2'),pg_temp.item('item1'),pg_temp.item('item3')]),'{"ok":true}'::jsonb,'reordena el conjunto válido');
select is(public.quitar_producto_live(pg_temp.item('item3')),'{"ok":true}'::jsonb,'quita sin borrar la publicación');
select is(public.mostrar_producto_live(pg_temp.uid(3930),pg_temp.item('item3'))->>'codigo','PRODUCTO_QUITADO','productos no muestra uno que ya quitó');
select is(public.pasar_siguiente_live(pg_temp.uid(3930),null)->>'codigo','LIVE_NO_ACTIVO','productos no pasa el producto antes de salir en vivo');
select is(public.iniciar_live(pg_temp.uid(3930))->>'codigo','LIVE_NO_ENCONTRADO','productos no inicia el live');
select is(public.finalizar_live(pg_temp.uid(3930))->>'codigo','LIVE_NO_ENCONTRADO','productos no termina el live');
select is(public.publicar_borrador(pg_temp.uid(3923),'Producto listo','Descripción válida.','otros','otros-otros','buen_estado',80,10,'1d')->>'ok','false','productos no publica el borrador del vendedor');
select is((select count(*) from storage.objects where bucket_id='fotos-productos' and name in (pg_temp.foto(3901),pg_temp.foto(3908))),0::bigint,'no lista objetos ajenos (distinto de descarga pública por URL)');
select throws_ok($$insert into storage.objects(bucket_id,name) values ('fotos-productos', pg_temp.uid(3901)::text||'/bbbbbbbb-0000-0000-0000-000000000002.jpg')$$,'42501',null,'no inserta en carpeta ajena');
select lives_ok($$insert into storage.objects(bucket_id,name) values ('fotos-productos',pg_temp.foto(3904))$$,'sube en su carpeta');
select is(pg_temp.rpc($q$with u as (update storage.objects set metadata='{"pisado":true}' where bucket_id='fotos-productos' and name=pg_temp.foto(3901) returning 1) select to_jsonb(count(*)) from u$q$),'0'::jsonb,'no puede sobrescribir un objeto ajeno');
-- El trigger de Storage bloquea DELETE directo aun para objetos propios. Comprobar
-- las vías permisivas de RLS, incluidas las políticas ALL, PUBLIC y roles heredados.
select ok((select relrowsecurity from pg_class where oid='storage.objects'::regclass),'Storage aplica RLS a fotos-productos');
select is((select count(*) from pg_policy p where p.polrelid='storage.objects'::regclass and p.polpermissive
  and p.polcmd in ('*','d','w')
  -- Las fotos de perfil sí las borra su dueño: una política atada a ese bucket no alcanza a este.
  and coalesce(pg_get_expr(p.polqual, p.polrelid), '') not like '((bucket_id = ''fotos-perfil''::text) AND %'
  and exists (
    select from unnest(p.polroles) r(rol) cross join (values ('anon'), ('authenticated')) cliente(nombre)
    where case when r.rol=0 then true else pg_has_role(cliente.nombre, r.rol, 'USAGE') end
  )),0::bigint,'ninguna política UPDATE, DELETE o ALL permite al cliente sobrescribir o borrar en fotos-productos');
select is(pg_temp.carga(3926,pg_temp.foto(3901),false)->>'codigo','FOTO_INVALIDA','no adjunta foto de vendedor');
select is(pg_temp.carga(3926,pg_temp.foto(3908),false)->>'codigo','FOTO_INVALIDA','no adjunta foto de otro usuario');
select is(pg_temp.carga(3926,pg_temp.foto(3904),true)->>'codigo','MODERADOR_NO_PUEDE_MOSTRAR','carga con mostrar se rechaza sin crear nada');
select pg_temp.como(3901);
select is((select count(*) from public.productos where id=pg_temp.uid(3926)),0::bigint,'los tres rechazos no crean producto');
select pg_temp.como(3904);
select pg_temp.guardar('carga',pg_temp.carga(3926,pg_temp.foto(3904),false)->>'live_producto_id');
select ok(pg_temp.item('carga') is not null,'carga rápida con su foto');
select is(pg_temp.carga(3926,pg_temp.foto(3904),false)->>'live_producto_id',pg_temp.dato('carga'),'reintento no crea ni audita dos veces');
select pg_temp.como(3901);
select is((select vendedor_id from public.productos where id=pg_temp.uid(3926)),pg_temp.uid(3901),'carga a nombre del vendedor');
select is((select producto_mostrado_id from public.lives where id=pg_temp.uid(3930)),null,'la carga no mueve la pantalla');
select is((select estado::text from public.productos where id=pg_temp.uid(3923)),'borrador','quitar no altera la publicación');
select pg_temp.guardar('carga_mostrada',pg_temp.carga(3927,pg_temp.foto(3901),true)->>'live_producto_id');
select ok(pg_temp.item('carga_mostrada') is not null and
  (select producto_mostrado_id=pg_temp.item('carga_mostrada') from public.lives where id=pg_temp.uid(3930)),
  'solo el vendedor puede cargar y mostrar en la misma llamada');
select is(public.iniciar_live(pg_temp.uid(3930)),'{"ok":true}'::jsonb,'vendedor puede iniciar normalmente');
select is((select producto_mostrado_id from public.lives where id=pg_temp.uid(3930)),pg_temp.item('item2'),'arranca con el orden que cambió el moderador');
select pg_temp.guardar('vendedor_msj',public.enviar_mensaje_live(pg_temp.uid(3930),'Soy el vendedor')->>'mensaje_id');
select pg_temp.como(3907);
select pg_temp.guardar('visitante_msj',public.enviar_mensaje_live(pg_temp.uid(3930),'Soy espectador')->>'mensaje_id');
select is(public.ocultar_mensaje_live(pg_temp.item('visitante_msj'))->>'codigo','MENSAJE_NO_ENCONTRADO','moderador de otro live no oculta');
select pg_temp.como(3904);
select pg_temp.guardar('prod_msj',public.enviar_mensaje_live(pg_temp.uid(3930),'No tengo chat')->>'mensaje_id');
select is(pg_temp.rpc('select to_jsonb(es_moderador) from public.live_mensajes where id=pg_temp.item(''prod_msj'')'),'false'::jsonb,'productos puede hablar como espectador, nunca como ayuda');
select is(public.ocultar_mensaje_live(pg_temp.item('visitante_msj'))->>'codigo','MENSAJE_NO_ENCONTRADO','sin permiso de chat no oculta');
select is(public.quitar_producto_live(pg_temp.item('item2'))->>'codigo','MODERADOR_NO_PUEDE_MOSTRAR','productos no quita lo que el vendedor decidió mostrar');
select is(public.reservar_producto_live(pg_temp.item('item2'),50)->>'codigo','MODERADOR_NO_PUEDE_COMPRAR','moderador vigente no reserva');
select pg_temp.como(3903);
select pg_temp.guardar('ayuda_msj',public.enviar_mensaje_live(pg_temp.uid(3930),'Soy ayuda')->>'mensaje_id');
select is(pg_temp.rpc('select to_jsonb(es_moderador) from public.live_mensajes where id=pg_temp.item(''ayuda_msj'')'),'true'::jsonb,'el servidor marca chat de ayuda');
select is(public.ocultar_mensaje_live(pg_temp.item('vendedor_msj'))->>'codigo','MENSAJE_DEL_VENDEDOR','ayuda no oculta al vendedor');
select is(public.ocultar_mensaje_live(pg_temp.item('visitante_msj')),'{"ok":true}'::jsonb,'ayuda oculta el mensaje del espectador');
select is((select count(*) from public.live_mensajes where id=pg_temp.item('visitante_msj')),0::bigint,'Realtime retira lo oculto a través del live y RLS deja de mostrarlo');
select ok((select pg_temp.item('visitante_msj')=any(mensajes_ocultos) from public.lives where id=pg_temp.uid(3930)),'el live emite la marca pública para retirar el mensaje');
set local role anon;
select is(pg_temp.rpc('select to_jsonb(es_moderador) from public.live_mensajes where id=pg_temp.item(''ayuda_msj'')'),'true'::jsonb,'anon solo ve la etiqueta de ayuda y el nombre público');
select throws_ok($$select usuario_id from public.live_mensajes$$,'42501',null,'no se expone el id del autor');
set local role authenticated;
select pg_temp.como(3910);
select pg_temp.guardar('reserva',public.reservar_producto_live(pg_temp.item('item2'),50)->>'reserva_id');
select ok(pg_temp.item('reserva') is not null,'espectador reserva normalmente');
select is(pg_temp.aceptar('extra')->>'codigo','MODERADOR_CON_RESERVA','reserva abierta impide aceptar');
select pg_temp.como(3905);
select is((select count(*) from public.live_reservas where id=pg_temp.item('reserva')),0::bigint,'vendido no abre la tabla de reservas');
select is(jsonb_array_length(public.listar_pagos_moderacion_live(pg_temp.uid(3930))->'pagos'),1,'vendido ve el pago por confirmar');
select is(public.editar_producto_live(pg_temp.item('item2'),60,'Descripción válida.')->>'codigo','PRODUCTO_RESERVADO','moderador tampoco edita un reservado');
select pg_temp.como(3901);
select is(public.ocultar_mensaje_live(pg_temp.item('prod_msj')),'{"ok":true}'::jsonb,'vendedor conserva ocultar e igualmente audita');
select is(pg_temp.codigo('select public.cambiar_permisos_moderador_live(pg_temp.uid(3930),pg_temp.uid(3905),false,false,false)'),'PERMISOS_REQUERIDOS','no se pueden apagar los tres permisos');
select is(pg_temp.codigo('select public.cambiar_permisos_moderador_live(pg_temp.uid(3930),pg_temp.uid(3905),true,false,true)'),'true','vendedor quita solo permiso de productos');
select pg_temp.como(3905);
select is(pg_temp.rpc('select to_jsonb(puede_chat and not puede_productos and puede_vendido) from public.live_moderadores where live_id=pg_temp.uid(3930)'),'true'::jsonb,'RLS deja leer el cambio de permisos propio');
select is(public.editar_producto_live(pg_temp.item('item1'),60,'Descripción válida.')->>'codigo','PRODUCTO_NO_ENCONTRADO','no puede editar tras perder el permiso');
select pg_temp.como(3901);
select is(pg_temp.codigo('select public.quitar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3904))'),'true','vendedor quita un moderador');
select pg_temp.como(3904);
select is(pg_temp.rpc('select to_jsonb(quitado_en is not null) from public.live_moderadores where live_id=pg_temp.uid(3930)'),'true'::jsonb,'mantiene RLS de la fila propia tras quitar para Realtime');
select is(pg_temp.codigo('select public.listar_productos_moderacion_live(pg_temp.uid(3930))'),'LIVE_NO_ENCONTRADO','quitado pierde el acceso privado a productos');
select is(public.editar_producto_live(pg_temp.item('item1'),60,'Descripción válida.')->>'codigo','PRODUCTO_NO_ENCONTRADO','quitado no edita');
select pg_temp.como(3909);
select is(pg_temp.aceptar('reactivar')->>'ok','true','aceptar un enlace nuevo reactiva a quien salió');
select is(pg_temp.rpc('select to_jsonb(count(*)) from public.live_moderadores where live_id=pg_temp.uid(3930) and quitado_en is null and puede_chat'),'1'::jsonb,'reactiva la misma fila con los nuevos permisos');
reset role;
insert into moderacion.cuentas(usuario_id,estado) values (pg_temp.uid(3905),'baneada');
set local role authenticated;
select pg_temp.como(3905);
select is(public.enviar_mensaje_live(pg_temp.uid(3930),'Aún no')->>'codigo','CUENTA_RESTRINGIDA','una cuenta suspendida no puede ayudar');
select is(pg_temp.aceptar('fin')->>'codigo','CUENTA_RESTRINGIDA','una cuenta suspendida no acepta');
select pg_temp.como(3901);
select is(pg_temp.rpc('select to_jsonb(count(*)) from public.live_actividad where live_id=pg_temp.uid(3930) and accion=''producto_creado'' and actor_id=pg_temp.uid(3904) and live_producto_id=pg_temp.item(''carga'')'),'1'::jsonb,'audita la carga del moderador solo una vez');
select is(pg_temp.rpc('select to_jsonb(count(*)) from public.live_actividad where accion=''mensaje_ocultado'' and mensaje_id in (pg_temp.item(''visitante_msj''),pg_temp.item(''prod_msj''))'),'2'::jsonb,'audita ambos mensajes ocultados');
select is(pg_temp.rpc($q$select to_jsonb(count(*)) from public.live_actividad where accion='producto_quitado'
  and actor_id=pg_temp.uid(3904) and producto_id=pg_temp.uid(3923) and created_at is not null$q$),
  '1'::jsonb,'se puede identificar el producto aun cuando su fila quitada no es visible');
select is(pg_temp.rpc($q$select to_jsonb(count(*)) from public.live_actividad where accion='productos_reordenados'
  and producto_id in (pg_temp.uid(3921),pg_temp.uid(3922))$q$),'2'::jsonb,'la reordenación identifica los dos productos que movió');
select bag_eq($q$
  select actor_id, accion, coalesce(producto_id,mensaje_id,moderador_id) as objeto
    from public.live_actividad where live_id=pg_temp.uid(3930)
     and accion in ('producto_agregado','producto_creado','producto_editado','mensaje_ocultado','moderador_permisos')
$q$,$q$values
  (pg_temp.uid(3901),'producto_agregado'::text,pg_temp.uid(3921)),
  (pg_temp.uid(3901),'producto_agregado',pg_temp.uid(3922)),
  (pg_temp.uid(3904),'producto_agregado',pg_temp.uid(3923)),
  (pg_temp.uid(3904),'producto_creado',pg_temp.uid(3926)),
  (pg_temp.uid(3901),'producto_creado',pg_temp.uid(3927)),
  (pg_temp.uid(3904),'producto_editado',pg_temp.uid(3921)),
  (pg_temp.uid(3903),'mensaje_ocultado',pg_temp.item('visitante_msj')),
  (pg_temp.uid(3901),'mensaje_ocultado',pg_temp.item('prod_msj')),
  (pg_temp.uid(3901),'moderador_permisos',pg_temp.uid(3905))
$q$,'actividad: atribuye actor, acción y objeto a vendedor y moderadores');
select bag_eq($q$
  select m.usuario_id,p.nombre_completo from public.live_moderadores m join public.perfiles_publicos p on p.id=m.usuario_id
   where m.live_id=pg_temp.uid(3930) and m.usuario_id in (pg_temp.uid(3902),pg_temp.uid(3904))
$q$,$q$values (pg_temp.uid(3902),'Nombre 3902'::text),(pg_temp.uid(3904),'Nombre 3904')$q$,
  'el vendedor resuelve los nombres de moderadores vigentes y quitados por perfiles_publicos');
select is(pg_temp.rpc($q$select to_jsonb(count(*)) from public.live_actividad where to_jsonb(live_actividad) ?| array['token','nota','texto']$q$),'0'::jsonb,'no registra credenciales, notas ni texto del chat');
select pg_temp.guardar('alta_chat_id',(select to_jsonb(m)->>'id' from public.live_moderadores m
  where live_id=pg_temp.uid(3930) and usuario_id=pg_temp.uid(3903)));
select is(public.quitar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3903)),'{"ok":true}'::jsonb,'el vendedor quita a quien aceptó el enlace');
select pg_temp.guardar('dir_nueva',public.volver_a_sumar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3903),true,false,false)->>'invitacion_id');
select ok(pg_temp.item('dir_nueva') is not null,'después de la baja se puede volver a invitar por dirigida');
select pg_temp.como(3903);
select is(public.aceptar_invitacion_live(p_invitacion_id=>pg_temp.item('dir_nueva')),
  jsonb_build_object('ok',true,'live_id',pg_temp.uid(3930)),'aceptar la nueva dirigida reactiva al moderador');
select is(public.listar_mis_invitaciones_live()->'invitaciones','[]'::jsonb,'aceptar por vía dirigida también limpia la bandeja');
select ok(pg_temp.dato('alta_chat_id') is not null and (select to_jsonb(m)->>'id' = pg_temp.dato('alta_chat_id')
  and quitado_en is null from public.live_moderadores m where live_id=pg_temp.uid(3930) and usuario_id=pg_temp.uid(3903)),
  'la reactivación conserva el id opaco en la misma fila');
select pg_temp.como(3901);
select is(public.quitar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3902)),'{"ok":true}'::jsonb,'el vendedor quita a quien aceptó por dirigida');
select is(public.volver_a_sumar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3902),false,false,false),
  pg_temp.error('PERMISOS_REQUERIDOS','Elegí al menos un permiso.'),'elegir todos apagados no vuelve a copiar los permisos anteriores');
-- Anular si una regresión creó la invitación vacía para no enmascarar las siguientes comprobaciones.
select public.anular_invitacion_live(id) from public.live_invitaciones where live_id=pg_temp.uid(3930)
  and destinatario_id=pg_temp.uid(3902) and estado='pendiente';
select pg_temp.guardar('dir_vendido_con_chat',public.volver_a_sumar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3902),true,false,true)->>'invitacion_id');
select is((select array[puede_chat,puede_productos,puede_vendido] from public.live_invitaciones where id=pg_temp.item('dir_vendido_con_chat')),
  array[true,false,true],'la elección explícita permite combinar chat y vendido');
select public.anular_invitacion_live(pg_temp.item('dir_vendido_con_chat'));
select pg_temp.guardar('dir_solo_vendido',public.volver_a_sumar_moderador_live(pg_temp.uid(3930),pg_temp.uid(3902),p_vendido=>true)->>'invitacion_id');
select is((select array[puede_chat,puede_productos,puede_vendido] from public.live_invitaciones where id=pg_temp.item('dir_solo_vendido')),
  array[false,false,true],'la elección explícita de solo vendido no copia otros permisos');
select pg_temp.como(3902);
select is(public.aceptar_invitacion_live(p_invitacion_id=>pg_temp.item('dir_solo_vendido'))->>'ok','true','se puede aceptar una dirigida nueva después de la baja');
select is((select count(*) from public.live_reservas where id=pg_temp.item('reserva')),0::bigint,'solo vendido no da acceso a las reservas');
select is(public.confirmar_pago_reserva(pg_temp.item('reserva')),'{"ok":true}'::jsonb,'solo vendido alcanza para confirmar el pago');
select pg_temp.como(3901);
select is(public.finalizar_live(pg_temp.uid(3930)),'{"ok":true}'::jsonb,'vendedor conserva finalizar');
select pg_temp.como(3902);
select is(pg_temp.aceptar('fin')->>'codigo','INVITACION_CADUCADA','terminar invalida los pendientes');
select is(pg_temp.rpc(format('select public.ver_invitacion_live(%L)->''estado''',pg_temp.dato('fin'))),'"caducada"'::jsonb,
  'la pantalla del enlace puede mostrar que terminó el live sin intentar aceptarlo');
select is(pg_temp.codigo('select public.listar_catalogo_moderacion_live(pg_temp.uid(3930))'),'LIVE_NO_ENCONTRADO','finalizado revoca acceso al catálogo');
select is(public.editar_producto_live(pg_temp.item('item1'),60,'Descripción válida.')->>'codigo','PRODUCTO_NO_ENCONTRADO','finalizado revoca el permiso de editar');
select is(public.enviar_mensaje_live(pg_temp.uid(3930),'Ya terminó')->>'codigo','LIVE_NO_ACTIVO','live finalizado no admite chat');
select is(pg_temp.rpc('select to_jsonb(count(*)) from public.live_actividad'),'0'::jsonb,'ni siquiera un moderador puede leer la actividad');
select pg_temp.como(3901);
select is((select precio from public.live_productos where id=pg_temp.item('item1')),65::numeric,'las ediciones denegadas no cambian el precio');
select is((select descripcion from public.productos where id=pg_temp.uid(3921)),'Descripción editada.','las ediciones denegadas no cambian la descripción');
select is(pg_temp.codigo('select public.cambiar_permisos_invitacion_live(pg_temp.item(''dir_id''),true,false,false)'),'INVITACION_USADA','no se cambian los permisos de una dirigida aceptada');

select pg_temp.como(3908);
select pg_temp.guardar('item_otro',public.agregar_producto_live(pg_temp.uid(3931),pg_temp.uid(3924),50)->>'live_producto_id');
select is(public.mostrar_producto_live(pg_temp.uid(3931),pg_temp.item('item_otro')),'{"ok":true}'::jsonb,'el vendedor previsualiza su producto');
select is(public.mostrar_producto_live(pg_temp.uid(3931),null),'{"ok":true}'::jsonb,'mostrar null despeja la pantalla');
select is((select producto_mostrado_id from public.lives where id=pg_temp.uid(3931)),null,'la vista previa quedó vacía');
select bag_eq($q$select actor_id,accion,producto_id from public.live_actividad where live_id=pg_temp.uid(3931)
  and accion in ('producto_mostrado','producto_ocultado')$q$,
  $q$values (pg_temp.uid(3908),'producto_mostrado'::text,pg_temp.uid(3924)),(pg_temp.uid(3908),'producto_ocultado',pg_temp.uid(3924))$q$,
  'mostrar null audita que el vendedor ocultó el producto, no que volvió a mostrarlo');
select is(public.iniciar_live(pg_temp.uid(3931)),'{"ok":true}'::jsonb,'el vendedor inicia con el único producto');
select is(public.pasar_siguiente_live(pg_temp.uid(3931),pg_temp.item('item_otro')),'{"ok":true,"live_producto_id":null}'::jsonb,'pasar sin siguiente despeja la pantalla');
select is((select producto_mostrado_id from public.lives where id=pg_temp.uid(3931)),null,'la pantalla queda vacía al pasar el último');
select bag_eq($q$select actor_id,accion,producto_id from public.live_actividad where live_id=pg_temp.uid(3931)
  and accion in ('producto_mostrado','producto_ocultado')$q$,
  $q$values (pg_temp.uid(3908),'producto_mostrado'::text,pg_temp.uid(3924)),(pg_temp.uid(3908),'producto_ocultado',pg_temp.uid(3924)),
    (pg_temp.uid(3908),'producto_mostrado',pg_temp.uid(3924)),(pg_temp.uid(3908),'producto_ocultado',pg_temp.uid(3924))$q$,
  'pasar el último también audita que el vendedor ocultó el producto');

reset role;
select is((select array_agg(tablename::text order by tablename) from pg_publication_tables
  where pubname='supabase_realtime' and tablename in ('live_moderadores','live_invitaciones','live_actividad')),
  array['live_invitaciones','live_moderadores'],'Realtime publica solo filas de moderadores e invitaciones');
select bag_eq($q$
  select c.relname::text,a.attname::text,format_type(a.atttypid,a.atttypmod),c.relreplident::text
    from pg_publication_tables p join pg_namespace n on n.nspname=p.schemaname
    join pg_class c on c.relnamespace=n.oid and c.relname=p.tablename
    join pg_index i on i.indrelid=c.oid and i.indisprimary
    join pg_attribute a on a.attrelid=c.oid and a.attnum=any(i.indkey)
   where p.pubname='supabase_realtime' and p.schemaname='public' and p.tablename in ('live_invitaciones','live_moderadores')
$q$,$q$values ('live_invitaciones'::text,'id'::text,'uuid'::text,'d'::text),('live_moderadores','id','uuid','d')$q$,
  'Realtime usa solo claves UUID opacas y replica identity predeterminada en ambas tablas nuevas');
select * from finish();
rollback;
