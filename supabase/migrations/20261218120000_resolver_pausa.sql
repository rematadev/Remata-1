create function public.mis_pausas() returns table(id uuid,titulo text,precio_base numeric,moneda text)
language sql stable security definer set search_path = '' as $$
  select s.id,p.titulo,p.precio_base,s.moneda
  from moderacion.pausas a join public.subastas s on s.id=a.subasta_id and s.producto_id=a.producto_id
  join public.productos p on p.id=a.producto_id
  where a.resuelta_en is null and s.estado='cancelada' and p.estado='archivado'
    and s.vendedor_id=auth.uid() and p.vendedor_id=auth.uid() and public.mi_cuenta_remata_habilitada()
    and not exists(select from public.ordenes where subasta_id=s.id)
    and not exists(select from moderacion.resultados_en_revision where subasta_id=s.id)
  order by a.creada_en desc,s.id;
$$;

create function public.resolver_pausa(p_subasta_id uuid,p_accion text,p_horas integer default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s public.subastas; p public.productos; producto uuid; destino uuid; inicio timestamptz;
begin
  if auth.uid() is null or p_accion is null or p_accion not in ('archivar','reiniciar') then return null; end if;
  if p_accion='reiniciar' and (p_horas is null or p_horas not in (1,3,6,12,24,72,168)) then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('remata.moderacion.cuentas',0));
  if not public.mi_cuenta_remata_habilitada() then return null; end if;
  select sub.* into s from public.subastas sub join moderacion.pausas a
    on a.subasta_id=sub.id and a.producto_id=sub.producto_id
    where sub.id=p_subasta_id and sub.vendedor_id=auth.uid() and sub.estado='cancelada'
    and a.resuelta_en is null for update of sub,a;
  if not found or exists(select from public.ordenes where subasta_id=s.id)
    or exists(select from moderacion.resultados_en_revision where subasta_id=s.id) then return null; end if;
  select * into p from public.productos where id=s.producto_id and vendedor_id=auth.uid() and estado='archivado' for update;
  if not found then return null; end if;
  destino:=s.id;
  if p_accion='reiniciar' then
    insert into public.productos(tienda_id,vendedor_id,categoria_id,subcategoria_id,titulo,descripcion,condicion,estado,precio_base,moneda,fotos)
      values(p.tienda_id,p.vendedor_id,p.categoria_id,p.subcategoria_id,p.titulo,p.descripcion,p.condicion,'en_subasta',p.precio_base,p.moneda,p.fotos)
      returning id into producto;
    inicio:=clock_timestamp();
    insert into public.subastas(producto_id,vendedor_id,estado,precio_actual,precio_reserva,incremento_minimo,moneda,inicia_en,finaliza_en)
      values(producto,s.vendedor_id,'activa',p.precio_base,s.precio_reserva,s.incremento_minimo,s.moneda,inicio,inicio+make_interval(hours=>p_horas))
      returning id into destino;
  end if;
  update moderacion.pausas set resuelta_en=now() where subasta_id=s.id;
  insert into moderacion.eventos(actor_id,objetivo_id,objetivo_tipo,accion,motivo)
    values(auth.uid(),s.id,'subasta',p_accion,'Decisión del vendedor: '||destino::text);
  return destino;
end;
$$;
revoke all on function public.mis_pausas(),public.resolver_pausa(uuid,text,integer) from public,anon,service_role;
grant execute on function public.mis_pausas(),public.resolver_pausa(uuid,text,integer) to authenticated;
