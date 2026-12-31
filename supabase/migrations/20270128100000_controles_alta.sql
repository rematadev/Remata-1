-- Altas directas de clientes: se controlan duración, inicio, moneda, reserva y estado.
-- Son triggers y no CHECK: las funciones SECURITY DEFINER y las filas viejas quedan igual.
create or replace function public.validar_alta_subasta_cliente() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.estado not in ('activa', 'programada')
    or new.total_pujas <> 0
    or new.ganador_id is not null
    or new.finalizada_real_en is not null
    or new.precio_actual is distinct from
       (select p.precio_base from public.productos p where p.id = new.producto_id)
  then
    raise exception using errcode = '42501', message = 'Valores iniciales de subasta no permitidos.';
  end if;
  if new.finaliza_en - new.inicia_en not in (
    interval '1 hour', interval '3 hours', interval '6 hours', interval '12 hours',
    interval '24 hours', interval '72 hours', interval '168 hours'
  ) then
    raise exception using errcode = '42501', message = 'La duración de la subasta no es una de las permitidas.';
  end if;
  if new.estado = 'activa'
    and new.inicia_en not between now() - interval '5 minutes' and now() + interval '5 minutes' then
    raise exception using errcode = '42501', message = 'Una subasta activa tiene que empezar ahora.';
  end if;
  if new.estado = 'programada' and new.inicia_en < now() then
    raise exception using errcode = '42501', message = 'Una subasta programada no puede empezar en el pasado.';
  end if;
  if new.moneda is distinct from 'BOB' then
    raise exception using errcode = '42501', message = 'La moneda tiene que ser BOB.';
  end if;
  if new.precio_reserva is not null then
    raise exception using errcode = '42501', message = 'La subasta no puede tener precio de reserva.';
  end if;
  return new;
end;
$$;

create function public.validar_producto_cliente() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.estado not in ('borrador', 'en_subasta') then
      raise exception using errcode = '42501', message = 'Un producto nuevo solo puede ser borrador o estar en subasta.';
    end if;
    if new.moneda is distinct from 'BOB' then
      raise exception using errcode = '42501', message = 'La moneda tiene que ser BOB.';
    end if;
  elsif new.moneda is distinct from old.moneda and new.moneda is distinct from 'BOB' then
    raise exception using errcode = '42501', message = 'La moneda tiene que ser BOB.';
  end if;
  return new;
end;
$$;
revoke all on function public.validar_producto_cliente() from public, anon, authenticated;

create trigger validar_valores_producto
before insert or update of moneda on public.productos
for each row execute function public.validar_producto_cliente();
