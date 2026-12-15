-- Only hide live listings. Completed orders still need their product metadata.
create function moderacion.publicacion_visible(p_producto uuid, p_subasta uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.subastas s
    join moderacion.cuentas c on c.usuario_id = s.vendedor_id
    where (s.id = p_subasta or s.producto_id = p_producto)
      and c.estado in ('en_revision', 'baneada')
      and s.estado in ('activa', 'programada')
      and not exists (select 1 from public.ordenes o where o.subasta_id = s.id)
  );
$$;
revoke all on function moderacion.publicacion_visible(uuid, uuid) from public;
grant execute on function moderacion.publicacion_visible(uuid, uuid) to anon, authenticated;

create policy subasta_visible on public.subastas as restrictive for select to anon, authenticated
  using (moderacion.publicacion_visible(null, id));
create policy producto_visible on public.productos as restrictive for select to anon, authenticated
  using (moderacion.publicacion_visible(id, null));
create policy puja_visible on public.pujas as restrictive for select to anon, authenticated
  using (moderacion.publicacion_visible(null, subasta_id));
