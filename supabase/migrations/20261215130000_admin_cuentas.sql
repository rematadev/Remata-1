create function public.buscar_cuentas_admin(p_busqueda text)
returns table(id uuid, nombre text, usuario text, estado text)
language sql stable security definer set search_path = '' as $$
  select u.id, u.nombre_completo, u.nombre_usuario, coalesce(c.estado, 'habilitada')
  from public.usuarios u left join moderacion.cuentas c on c.usuario_id=u.id
  where (select public.es_admin_remata()) and (
    strpos(lower(concat_ws(' ',u.nombre_usuario,u.nombre_completo)),lower(btrim(p_busqueda)))>0
    or u.id::text=btrim(p_busqueda))
  order by u.nombre_completo,u.id limit 50;
$$;

create function public.historial_admin()
returns table(actor_id uuid, objetivo_id uuid, objetivo_tipo text, accion text, motivo text, creado_en timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.actor_id,e.objetivo_id,e.objetivo_tipo,e.accion,e.motivo,e.creado_en
  from moderacion.eventos e where (select public.es_admin_remata())
  order by e.creado_en desc,e.id desc limit 100;
$$;

create function public.moderar_cuenta(p_usuario uuid,p_accion text,p_motivo text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin_remata() or p_usuario is null or p_usuario=auth.uid()
    or p_accion is null or p_accion not in ('en_revision','baneada','reactivar')
    or coalesce(length(btrim(p_motivo)),0) not between 1 and 500 then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('remata.moderacion.cuentas',0));
  if not public.es_admin_remata()
    or exists(select 1 from moderacion.administradores where usuario_id=p_usuario)
    or not exists(select 1 from public.usuarios where id=p_usuario) then return false; end if;
  if p_accion='reactivar' then
    delete from moderacion.cuentas where usuario_id=p_usuario;
  else
    insert into moderacion.cuentas(usuario_id,estado) values(p_usuario,p_accion)
    on conflict(usuario_id) do update set estado=excluded.estado, actualizado_en=now()
      where moderacion.cuentas.estado<>excluded.estado;
  end if;
  if not found then return false; end if;
  insert into moderacion.eventos(actor_id,objetivo_id,objetivo_tipo,accion,motivo)
  values(auth.uid(),p_usuario,'cuenta',p_accion,btrim(p_motivo));
  return true;
end;
$$;
revoke all on function public.buscar_cuentas_admin(text),public.historial_admin(),public.moderar_cuenta(uuid,text,text) from public,anon,service_role;
grant execute on function public.buscar_cuentas_admin(text),public.historial_admin(),public.moderar_cuenta(uuid,text,text) to authenticated;
