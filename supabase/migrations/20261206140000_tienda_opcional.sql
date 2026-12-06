-- S3 (tienda-opcional T1): la tienda es opcional para publicar.
-- productos.tienda_id pasa a nullable; borrar una tienda conserva sus productos
-- (tienda_id → null); si un producto indica tienda, tiene que ser del vendedor.
-- Re-runnable.

alter table public.productos alter column tienda_id drop not null;

alter table public.productos drop constraint if exists productos_tienda_id_fkey;
alter table public.productos
  add constraint productos_tienda_id_fkey
  foreign key (tienda_id) references public.tiendas (id) on delete set null;

-- RLS on productos only checks vendedor_id; this also covers privileged writes.
-- tiendas is publicly readable, so SECURITY INVOKER sees the owner.
create or replace function public.validar_tienda_producto()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.tienda_id is not null and not exists (
    select 1 from public.tiendas t
    where t.id = new.tienda_id and t.usuario_id = new.vendedor_id
  ) then
    raise exception using
      errcode = 'check_violation',
      message = 'La tienda no pertenece al vendedor.';
  end if;
  return new;
end;
$$;

drop trigger if exists validar_tienda_producto on public.productos;
create trigger validar_tienda_producto
before insert or update of tienda_id, vendedor_id on public.productos
for each row
execute function public.validar_tienda_producto();
