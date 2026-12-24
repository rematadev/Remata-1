-- crear_producto_live: producto y alta en el live, todo o nada, repetible.
begin;
select plan(37);

-- 3501 vende (con tienda), 3502 otro vendedor con live, 3503 restringido.
insert into auth.users(id, phone_confirmed_at)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, now() from generate_series(3501,3503) as n;
insert into public.usuarios(id, telefono, nombre_completo)
select ('00000000-0000-0000-0000-00000000' || n)::uuid, '7100' || n, 'Usuario ' || n
  from generate_series(3501,3503) as n;
insert into public.tiendas(id, usuario_id, slug)
values ('00000000-0000-0000-0000-000000003509','00000000-0000-0000-0000-000000003501','tienda-3501');
insert into public.lives(id,vendedor_id,titulo,estado) values
  ('00000000-0000-0000-0000-000000003530','00000000-0000-0000-0000-000000003501','Live uno','preparando'),
  ('00000000-0000-0000-0000-000000003531','00000000-0000-0000-0000-000000003502','Live dos','en_vivo');

create function pg_temp.uid(n int) returns uuid language sql
as $$ select ('00000000-0000-0000-0000-00000000' || n)::uuid $$;
create function pg_temp.ruta(dueno int, i int) returns text language sql
as $$ select pg_temp.uid(dueno)::text || '/bbbbbbbb-0000-0000-0000-' || lpad(i::text, 12, '0') || '.jpg' $$;
insert into storage.objects(bucket_id, name, created_at)
select 'fotos-productos', pg_temp.ruta(d, i), now() - age
  from (values (3501, 1, interval '1 minute'), (3501, 2, interval '1 minute'),
               (3501, 3, interval '13 hours'), (3502, 4, interval '1 minute')) as f(d, i, age);

create function pg_temp.como(n int) returns text language sql
as $$ select set_config('request.jwt.claims',
  format('{"sub":"%s","iss":"https://proyecto.supabase.co/auth/v1"}', pg_temp.uid(n)), true) $$;
create function pg_temp.crear(
  id int, titulo text default 'Florero de cerámica', precio numeric default 80,
  condicion text default 'buen_estado', ruta text default pg_temp.ruta(3501, 1), live int default 3530
) returns jsonb language sql
as $$ select public.crear_producto_live(pg_temp.uid(live), pg_temp.uid(id), titulo, precio, condicion, ruta) $$;
create function pg_temp.total() returns bigint language sql security definer
as $$ select (select count(*) from public.productos) * 1000 + (select count(*) from public.live_productos) $$;
create temp table antes as select pg_temp.total() as n;
grant select on antes to authenticated;

set local role authenticated;
select pg_temp.como(3501);
select is(pg_temp.crear(3540, '  Florero de cerámica  ', 80.005) - 'live_producto_id',
  '{"ok":true,"producto_id":"00000000-0000-0000-0000-000000003540"}'::jsonb, 'crea en un live en preparación');
reset role;
select results_eq(
  $$select vendedor_id, tienda_id, titulo, categoria_id, subcategoria_id, condicion::text, estado::text,
           precio_base, moneda, descripcion from public.productos where id = pg_temp.uid(3540)$$,
  $$values (pg_temp.uid(3501), pg_temp.uid(3509), 'Florero de cerámica'::text, 'otros'::text, 'otros-otros'::text,
            'buen_estado'::text, 'borrador'::text, 80.01::numeric, 'BOB'::text, ''::text)$$, 'columnas del producto');
select is((select fotos from public.productos where id = pg_temp.uid(3540)),
  jsonb_build_array('https://proyecto.supabase.co/storage/v1/object/public/fotos-productos/' || pg_temp.ruta(3501, 1)),
  'guarda la URL pública completa');
select results_eq($$select live_id, precio, estado::text from public.live_productos where producto_id = pg_temp.uid(3540)$$,
  $$values (pg_temp.uid(3530), 80.01::numeric, 'disponible'::text)$$, 'queda en el live con su precio');

-- Repetir la misma solicitud no duplica nada.
set local role authenticated;
select pg_temp.como(3501);
select is(pg_temp.crear(3540, '  Florero de cerámica  ', 80.005),
  jsonb_build_object('ok', true, 'producto_id', pg_temp.uid(3540), 'live_producto_id',
    (select id from public.live_productos where producto_id = pg_temp.uid(3540))), 'repetir devuelve los mismos ids');
select is(pg_temp.total(), (select n + 1001 from antes), 'sin duplicados');
select is(pg_temp.crear(3540, 'Otro título', 80.01)->>'codigo', 'SOLICITUD_REUSADA', 'mismo id, otro título');
select is(pg_temp.crear(3540, precio => 90)->>'codigo', 'SOLICITUD_REUSADA', 'mismo id, otro precio');
select is(pg_temp.crear(3540, precio => 80.01, condicion => 'como_nuevo')->>'codigo', 'SOLICITUD_REUSADA', 'mismo id, otra condición');
select is(pg_temp.crear(3540, precio => 80.01, ruta => pg_temp.ruta(3501, 2))->>'codigo', 'SOLICITUD_REUSADA', 'mismo id, otra foto');

-- Validaciones: nada queda guardado.
select is(pg_temp.crear(3541, 'Taza')->>'codigo', 'TITULO_INVALIDO', 'título corto');
select is(pg_temp.crear(3541, repeat('a', 121))->>'codigo', 'TITULO_INVALIDO', 'título largo');
select is(pg_temp.crear(3541, null)->>'codigo', 'TITULO_INVALIDO', 'sin título');
select is(pg_temp.crear(3541, precio => 0.99)->>'codigo', 'PRECIO_INVALIDO', 'precio menor que 1');
select is(pg_temp.crear(3541, precio => 'NaN')->>'codigo', 'PRECIO_INVALIDO', 'NaN');
select is(pg_temp.crear(3541, precio => 10000000000)->>'codigo', 'PRECIO_INVALIDO', 'precio enorme');
select is(pg_temp.crear(3541, precio => 999999.01)->>'codigo', 'PRECIO_INVALIDO', 'más que el tope de publicar');
select is(pg_temp.crear(3541, condicion => null)->>'codigo', 'CONDICION_INVALIDA', 'la condición es obligatoria');
select is(pg_temp.crear(3541, condicion => 'roto')->>'codigo', 'CONDICION_INVALIDA', 'condición inexistente');
select is(pg_temp.crear(3541, ruta => null)->>'codigo', 'FOTO_INVALIDA', 'sin foto');
select is(pg_temp.crear(3541, ruta => pg_temp.ruta(3501, 99))->>'codigo', 'FOTO_INVALIDA', 'foto que no existe');
select is(pg_temp.crear(3541, ruta => pg_temp.ruta(3502, 4))->>'codigo', 'FOTO_INVALIDA', 'foto de otro');
select is(pg_temp.crear(3541, ruta => 'https://evil.example/x.jpg')->>'codigo', 'FOTO_INVALIDA', 'URL arbitraria');
select is(pg_temp.crear(3541, ruta => pg_temp.ruta(3501, 3))->>'codigo', 'FOTO_INVALIDA', 'foto de hace más de 12 horas');
select is(pg_temp.crear(null)->>'codigo', 'DATOS_INVALIDOS', 'sin id de solicitud');
select is(pg_temp.crear(3541, live => 3531),
  '{"ok":false,"codigo":"LIVE_NO_ENCONTRADO","error":"Live no encontrado."}'::jsonb, 'live de otro');
select is(pg_temp.total(), (select n + 1001 from antes), 'ningún rechazo deja producto huérfano');
select pg_temp.como(3502);
select is(pg_temp.crear(3540, live => 3531, ruta => pg_temp.ruta(3502, 4))->>'codigo', 'SOLICITUD_REUSADA', 'id de un producto ajeno');

-- Con el live finalizado no se crea, pero la repetición de algo ya creado responde igual.
reset role;
update public.lives set estado = 'finalizado' where id = pg_temp.uid(3530);
set local role authenticated;
select pg_temp.como(3501);
select is(pg_temp.crear(3542)->>'codigo', 'ESTADO_LIVE', 'live finalizado');
select is(pg_temp.crear(3540, precio => 80.01)->>'ok', 'true', 'repetición tras finalizar');
select is(pg_temp.total(), (select n + 1001 from antes), 'sin producto huérfano');

reset role;
insert into moderacion.cuentas(usuario_id, estado) values (pg_temp.uid(3503), 'baneada');
set local role authenticated;
select pg_temp.como(3503);
select is(pg_temp.crear(3543)->>'codigo', 'CUENTA_RESTRINGIDA', 'restringido');
set local request.jwt.claims='{}';
select is(pg_temp.crear(3543)->>'codigo', 'SIN_SESION', 'sin sesión');
set local role anon;
select throws_ok($$select pg_temp.crear(3543)$$, '42501', null, 'anon no ejecuta');

-- Otro vendedor inserta el mismo id entre la consulta y el alta: código propio, no 23505.
reset role;
update public.lives set estado = 'en_vivo' where id = pg_temp.uid(3530);
create function pg_temp.adelantarse() returns trigger language plpgsql as $$
begin
  if pg_trigger_depth() = 1 and new.id = pg_temp.uid(3544) then
    insert into public.productos(id, vendedor_id, categoria_id, subcategoria_id, titulo, condicion, precio_base)
    values (new.id, pg_temp.uid(3502), 'otros', 'otros-otros', 'Producto ajeno', 'buen_estado', 10);
  end if;
  return new;
end;
$$;
create trigger adelantarse before insert on public.productos for each row execute function pg_temp.adelantarse();
set local role authenticated;
select pg_temp.como(3501);
select is(pg_temp.crear(3544, precio => 999999)->>'codigo', 'SOLICITUD_REUSADA', 'id tomado al mismo tiempo');
reset role;
drop trigger adelantarse on public.productos;
set local role authenticated;
select pg_temp.como(3501);
select is(pg_temp.crear(3545, precio => 999999)->>'ok', 'true', 'el tope es válido');
select is(pg_temp.crear(3546, repeat('🎈', 61))->>'ok', 'true', '61 emoji son 61 caracteres');

select * from finish();
rollback;
