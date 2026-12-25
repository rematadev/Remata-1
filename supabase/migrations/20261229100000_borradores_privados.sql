-- productos_select_public deja leer todo: un borrador ajeno solo se ve si ya es público por otro lado.
create function moderacion.borrador_visible(p_producto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
      select from public.live_productos lp join public.lives l on l.id = lp.live_id
      where lp.producto_id = p_producto and lp.quitado_en is null and l.estado = 'en_vivo'
    )
    -- Una subasta sin ganador devuelve el producto a borrador, pero su página sigue siendo pública.
    or exists (select from public.subastas where producto_id = p_producto)
    or exists (select from public.live_reservas where producto_id = p_producto and comprador_id = (select auth.uid()));
$$;
revoke all on function moderacion.borrador_visible(uuid) from public, anon, authenticated, service_role;
grant execute on function moderacion.borrador_visible(uuid) to anon, authenticated;

create policy borrador_privado on public.productos as restrictive for select to anon, authenticated
  using (estado <> 'borrador' or vendedor_id = (select auth.uid()) or moderacion.borrador_visible(id));
