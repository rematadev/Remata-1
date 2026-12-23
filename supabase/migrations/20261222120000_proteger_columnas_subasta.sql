-- El vendedor podía escribir directo precio, pujas, ganador y cierre de su subasta.
-- Toda modificación legítima de subastas pasa por funciones SECURITY DEFINER.
-- current_user deja pasar a esas funciones, a pg_cron y a service_role.
create function public.proteger_subasta_cliente() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    raise exception using
      errcode = '42501',
      message = 'La subasta no se puede modificar directamente.';
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_subasta_cliente() from public, anon, authenticated;

create trigger proteger_subasta_cliente
before update on public.subastas
for each row execute function public.proteger_subasta_cliente();

create function public.validar_alta_subasta_cliente() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and (
    new.estado not in ('activa', 'programada')
    or new.total_pujas <> 0
    or new.ganador_id is not null
    or new.finalizada_real_en is not null
    or new.precio_actual is distinct from
       (select p.precio_base from public.productos p where p.id = new.producto_id)
  ) then
    raise exception using
      errcode = '42501',
      message = 'Valores iniciales de subasta no permitidos.';
  end if;
  return new;
end;
$$;
revoke all on function public.validar_alta_subasta_cliente() from public, anon, authenticated;

-- El nombre ordena después de validar_alta: la cuenta restringida se informa primero.
create trigger validar_valores_iniciales
before insert on public.subastas
for each row execute function public.validar_alta_subasta_cliente();

-- productos conserva UPDATE de cliente (p. ej. vincular la tienda), salvo estado y dueño.
create function public.proteger_producto_cliente() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and (
    new.estado is distinct from old.estado
    or new.vendedor_id is distinct from old.vendedor_id
  ) then
    raise exception using
      errcode = '42501',
      message = 'El estado y el vendedor del producto no se pueden cambiar.';
  end if;
  return new;
end;
$$;
revoke all on function public.proteger_producto_cliente() from public, anon, authenticated;

create trigger proteger_producto_cliente
before update of estado, vendedor_id on public.productos
for each row execute function public.proteger_producto_cliente();
