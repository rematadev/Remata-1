create table moderacion.pausas (
  subasta_id uuid primary key references public.subastas(id),
  producto_id uuid unique not null references public.productos(id),
  creada_en timestamptz not null default now(),
  resuelta_en timestamptz
);
alter table moderacion.pausas enable row level security;
revoke all on moderacion.pausas from public, anon, authenticated, service_role;

-- Even after resolution, the original never goes back into the feed.
create function moderacion.sin_pausa(producto uuid, subasta uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists(select from moderacion.pausas where producto_id=producto or subasta_id=subasta)
    and not exists(select from moderacion.resultados_en_revision
                   where resuelto_en is null and (producto_id=producto or subasta_id=subasta));
$$;
revoke all on function moderacion.sin_pausa(uuid,uuid) from public;
grant execute on function moderacion.sin_pausa(uuid,uuid) to authenticated,anon;
create policy sin_pausa on public.productos as restrictive for select to authenticated,anon
  using (moderacion.sin_pausa(id,null));
create policy sin_pausa on public.subastas as restrictive for select to authenticated,anon
  using (moderacion.sin_pausa(null,id));
create policy sin_pausa on public.pujas as restrictive for select to authenticated,anon
  using (moderacion.sin_pausa(null,subasta_id));

create function moderacion.pausar_ventas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  with pausadas as (
    update public.subastas s set estado='cancelada',finalizada_real_en=now()
    where vendedor_id=new.usuario_id and estado in ('activa','programada')
      and (s.finaliza_en > statement_timestamp() or s.estado='programada'
           or s.ganador_id is null or s.total_pujas=0 or s.precio_actual<s.precio_reserva)
      and not exists(select from public.ordenes where subasta_id=s.id)
      and not exists(select from moderacion.resultados_en_revision where subasta_id=s.id)
    returning id,producto_id
  ), registradas as (
    insert into moderacion.pausas(subasta_id,producto_id) select * from pausadas returning producto_id
  ) update public.productos set estado='archivado' where id in (select producto_id from registradas);
  return new;
end;
$$;
revoke all on function moderacion.pausar_ventas() from public,anon,authenticated,service_role;
create trigger pausar_ventas after insert or update of estado on moderacion.cuentas
for each row execute function moderacion.pausar_ventas();
update moderacion.cuentas set estado=estado;

create function public.mis_resultados_retenidos() returns table(id uuid,titulo text)
language sql stable security definer set search_path = '' as $$
  select r.subasta_id,p.titulo from moderacion.resultados_en_revision r
  join public.productos p on p.id=r.producto_id
  where r.vendedor_id=auth.uid() and r.resuelto_en is null
    and public.mi_cuenta_remata_habilitada()
    and not exists(select from public.ordenes where subasta_id=r.subasta_id)
  order by r.creado_en desc,r.subasta_id;
$$;
revoke all on function public.mis_resultados_retenidos() from public,anon,service_role;
grant execute on function public.mis_resultados_retenidos() to authenticated;
create function moderacion.validar_alta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas',0));
  if exists(select from moderacion.cuentas where usuario_id=new.vendedor_id) then
    raise exception 'Cuenta restringida.' using errcode='42501';
  end if;
  if tg_table_name='subastas' then
    if not exists(select from public.productos where id=new.producto_id and vendedor_id=new.vendedor_id) then
      raise exception 'Producto no disponible.' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function moderacion.validar_alta() from public,anon,authenticated,service_role;
create trigger validar_alta before insert on public.productos for each row execute function moderacion.validar_alta();
create trigger validar_alta before insert on public.subastas for each row execute function moderacion.validar_alta();
