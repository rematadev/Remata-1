-- Entrega, T8: "Envío gratis" se muestra antes de comprar y se respeta después.

-- Ofrece envío gratis quien paga el Yango y ya cargó horarios.
create function moderacion.ofrece_envio_gratis(p_vendedor_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from public.envios_config c where c.vendedor_id = p_vendedor_id and c.paga = 'vendedor')
     and exists (select 1 from public.envios_franjas f where f.vendedor_id = p_vendedor_id);
$$;

-- La configuración es privada: solo sale quién lo ofrece. Una cuenta restringida no lo muestra.
create function public.vendedores_envio_gratis(p_vendedores uuid[]) returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select distinct v from unnest(p_vendedores) v
   where cardinality(p_vendedores) <= 200
     and moderacion.ofrece_envio_gratis(v)
     and not exists (select 1 from moderacion.cuentas m where m.usuario_id = v);
$$;

-- Queda fijo al crear la orden, sin importar por dónde se cree. Las anteriores quedan en falso.
alter table public.ordenes add column envio_gratis boolean not null default false;

create function moderacion.fijar_envio_gratis() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.envio_gratis := moderacion.ofrece_envio_gratis(new.vendedor_id);
  return new;
end;
$$;
create trigger fijar_envio_gratis before insert on public.ordenes
  for each row execute function moderacion.fijar_envio_gratis();

-- Quién paga el próximo viaje cuando ya está decidido: quien faltó en el último que salió o, si no,
-- quien vende si la compra se hizo con envío gratis. Null si manda la configuración.
create or replace function moderacion.paga_por_falta(p_orden_id uuid) returns text
language sql stable set search_path = ''
as $$
  select coalesce(
    (select case when e.estado = 'fallido' then e.falto end from public.envios e
      where e.orden_id = o.id and e.pedido_en is not null order by e.numero desc limit 1),
    case when o.envio_gratis then 'vendedor' end)
    from public.ordenes o where o.id = p_orden_id;
$$;

revoke all on function moderacion.ofrece_envio_gratis(uuid), moderacion.fijar_envio_gratis(),
  public.vendedores_envio_gratis(uuid[]) from public, anon, authenticated;
grant execute on function public.vendedores_envio_gratis(uuid[]) to anon, authenticated;
