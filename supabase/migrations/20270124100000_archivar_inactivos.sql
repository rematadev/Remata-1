-- Lo que queda "Sin publicar" 7 días sin actividad se archiva; su dueño lo puede recuperar.
alter table public.productos
  add column actividad_en timestamptz not null default now(),
  -- Distingue lo archivado por inactividad de lo archivado por una pausa de moderación.
  add column archivado_inactivo_en timestamptz;

create index productos_borrador_actividad_idx on public.productos (actividad_en) where estado = 'borrador';

-- Invoker: current_user separa al cliente de las funciones del servidor.
create function moderacion.marcar_actividad_producto() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if current_user in ('anon', 'authenticated') then
      new.actividad_en := now();
      new.archivado_inactivo_en := null;
    end if;
    return new;
  end if;
  if current_user in ('anon', 'authenticated') and (
    new.actividad_en is distinct from old.actividad_en
    or new.archivado_inactivo_en is distinct from old.archivado_inactivo_en
  ) then
    raise exception using errcode = '42501', message = 'La actividad del producto no se puede cambiar.';
  end if;
  if new.actividad_en is not distinct from old.actividad_en then new.actividad_en := now(); end if;
  if new.estado <> 'archivado' then new.archivado_inactivo_en := null; end if;
  return new;
end;
$$;
create trigger marcar_actividad_producto before insert or update on public.productos
for each row execute function moderacion.marcar_actividad_producto();

create function moderacion.reiniciar_al_quitar_de_live() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.productos set actividad_en = now() where id = new.producto_id;
  return null;
end;
$$;
create trigger reiniciar_actividad after update of quitado_en on public.live_productos
for each row when (new.quitado_en is distinct from old.quitado_en)
execute function moderacion.reiniciar_al_quitar_de_live();

create function moderacion.reiniciar_al_finalizar_live() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.productos p
    where p.id in (select producto_id from public.live_productos where live_id = new.id and quitado_en is null)
    order by p.id for no key update;
  update public.productos set actividad_en = now()
    where id in (select producto_id from public.live_productos where live_id = new.id and quitado_en is null);
  return null;
end;
$$;
create trigger reiniciar_actividad after update of estado on public.lives
for each row when (new.estado = 'finalizado' and old.estado <> 'finalizado')
execute function moderacion.reiniciar_al_finalizar_live();

create function moderacion.archivar_inactivos() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_total integer := 0;
begin
  -- skip locked: nunca espera, así no se cruza con el orden de candados de lives y reservas.
  for v_id in
    select id from public.productos
     where estado = 'borrador' and actividad_en <= now() - interval '7 days'
       for update skip locked
  loop
    -- Sentencia aparte: con el producto ya bloqueado ve las altas confirmadas recién.
    update public.productos p set estado = 'archivado', archivado_inactivo_en = now()
     where p.id = v_id
       and not exists (select 1 from public.subastas s where s.producto_id = p.id)
       and not exists (
         select 1 from public.live_productos lp join public.lives l on l.id = lp.live_id
          where lp.producto_id = p.id and lp.quitado_en is null and l.estado in ('preparando', 'en_vivo'))
       and not exists (
         select 1 from public.live_reservas r
          where r.producto_id = p.id and (r.estado = 'abierta' or (r.estado = 'pagada' and not exists (
            select 1 from public.ordenes o where o.live_reserva_id = r.id and o.estado = 'cancelada'))))
       and not exists (select 1 from public.pagos g where g.producto_id = p.id and g.estado = 'pendiente');
    if found then v_total := v_total + 1; end if;
  end loop;
  return v_total;
end;
$$;

create function public.recuperar_producto(p_producto_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_producto public.productos%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_producto from public.productos
   where id = p_producto_id and vendedor_id = (select auth.uid()) for update;
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  if v_producto.estado = 'borrador' then return jsonb_build_object('ok', true); end if;
  if v_producto.estado <> 'archivado' or v_producto.archivado_inactivo_en is null then
    return moderacion.error_live('PRODUCTO_NO_ARCHIVADO', 'Este producto no se puede recuperar.');
  end if;
  update public.productos set estado = 'borrador' where id = p_producto_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Lo archivado no se subasta sin recuperarlo antes.
create function moderacion.impedir_subasta_archivada() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_archivado timestamptz;
begin
  select archivado_inactivo_en into v_archivado from public.productos where id = new.producto_id for share;
  if v_archivado is not null then
    raise exception using errcode = '42501', message = 'Recuperá el producto antes de subastarlo.';
  end if;
  return new;
end;
$$;
create trigger impedir_subasta_archivada before insert on public.subastas
for each row execute function moderacion.impedir_subasta_archivada();

revoke all on function moderacion.marcar_actividad_producto(), moderacion.reiniciar_al_quitar_de_live(),
  moderacion.reiniciar_al_finalizar_live(), moderacion.archivar_inactivos(), moderacion.impedir_subasta_archivada(),
  public.recuperar_producto(uuid) from public, anon, authenticated, service_role;
grant execute on function public.recuperar_producto(uuid) to authenticated;

-- Archivado por inactividad sigue siendo privado, igual que el borrador.
alter policy borrador_privado on public.productos
  using ((estado <> 'borrador' and archivado_inactivo_en is null)
    or vendedor_id = (select auth.uid()) or moderacion.borrador_visible(id));

select cron.schedule('archivar-inactivos', '15 * * * *', $$select moderacion.archivar_inactivos()$$);
