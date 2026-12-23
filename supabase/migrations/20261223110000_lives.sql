-- Lives de venta: lives, claves del canal y productos en vivo. Se escribe solo por RPC.

create type public.estado_live as enum ('preparando', 'en_vivo', 'finalizado');
create type public.estado_live_producto as enum ('disponible', 'reservado', 'vendido');

create table public.lives (
  id uuid primary key default extensions.gen_random_uuid(),
  vendedor_id uuid not null references public.usuarios (id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 80),
  estado public.estado_live not null default 'preparando',
  playback_url text,
  producto_mostrado_id uuid,
  -- Realtime no avisa de filas que dejan de ser visibles: el feed quita estos mensajes.
  mensajes_ocultos uuid[] not null default '{}',
  iniciado_en timestamptz,
  finalizado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index lives_vendedor_abierto_idx on public.lives (vendedor_id) where estado <> 'finalizado';
create index lives_estado_idx on public.lives (estado, iniciado_en desc);
create trigger set_lives_updated_at before update on public.lives
for each row execute function public.set_updated_at();

-- Secretos del canal de video: solo service_role.
create table public.live_canales (
  live_id uuid primary key references public.lives (id) on delete cascade,
  channel_arn text not null,
  ingest_endpoint text not null,
  stream_key text not null,
  -- Último intento fallido de borrar el canal: la limpieza deja esos para el final.
  limpieza_fallida_en timestamptz,
  created_at timestamptz not null default now()
);

create table public.live_productos (
  id uuid primary key default extensions.gen_random_uuid(),
  live_id uuid not null references public.lives (id) on delete cascade,
  producto_id uuid not null references public.productos (id) on delete cascade,
  precio numeric(12, 2) not null check (precio >= 1),
  moneda text not null default 'BOB',
  estado public.estado_live_producto not null default 'disponible',
  vence_en timestamptz,
  comprador_nombre text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint live_productos_live_producto_key unique (live_id, producto_id)
);
create index live_productos_producto_id_idx on public.live_productos (producto_id);
create trigger set_live_productos_updated_at before update on public.live_productos
for each row execute function public.set_updated_at();

alter table public.lives add constraint lives_producto_mostrado_fk
  foreign key (producto_mostrado_id) references public.live_productos (id) on delete set null;

alter table public.lives enable row level security;
alter table public.live_canales enable row level security;
alter table public.live_productos enable row level security;

revoke all on public.lives, public.live_canales, public.live_productos from public, anon, authenticated;
grant select on public.lives, public.live_productos to anon, authenticated;
grant select, insert, update, delete on public.lives, public.live_canales, public.live_productos to service_role;

-- Los finalizados siguen legibles para que Realtime entregue el fin del live.
create policy lives_select on public.lives for select to anon, authenticated
  using (estado in ('en_vivo', 'finalizado') or vendedor_id = (select auth.uid()));
create policy live_productos_select on public.live_productos for select to anon, authenticated
  using (exists (select 1 from public.lives l where l.id = live_id));

create policy cuenta_remata_habilitada on public.lives as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));
create policy cuenta_remata_habilitada on public.live_productos as restrictive for all to authenticated
  using ((select public.mi_cuenta_remata_habilitada())) with check ((select public.mi_cuenta_remata_habilitada()));

create function moderacion.error_live(p_codigo text, p_error text) returns jsonb
language sql immutable set search_path = ''
as $$ select jsonb_build_object('ok', false, 'codigo', p_codigo, 'error', p_error); $$;

-- Puerta común de las RPC de lives. Toma primero el candado de moderación.
create function moderacion.bloqueo_live(p_exige_verificado boolean) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return moderacion.error_live('SIN_SESION', 'Necesitás iniciar sesión.');
  end if;
  if not moderacion.puede_actuar() then
    return moderacion.error_live('CUENTA_RESTRINGIDA', 'Tu cuenta está suspendida.');
  end if;
  if p_exige_verificado and not exists (
    select 1 from auth.users a join public.usuarios u on u.id = a.id
    where a.id = (select auth.uid()) and a.phone_confirmed_at is not null
  ) then
    return moderacion.error_live('NO_VERIFICADO', 'Verificá tu celular y completá tu perfil para continuar.');
  end if;
  return null;
end;
$$;

-- Nombre público en lives: nombre e inicial del apellido ("Rodrigo G.").
create function moderacion.nombre_corto(p_usuario_id uuid) returns text
language sql stable set search_path = ''
as $$
  select partes[1] || coalesce(' ' || upper(left(coalesce(nullif(btrim(apellido), ''), partes[2]), 1)) || '.', '')
    from (select apellido, regexp_split_to_array(btrim(coalesce(nullif(btrim(nombre), ''), nombre_completo)), '\s+') as partes
            from public.usuarios where id = p_usuario_id) u;
$$;

-- Puja más alta de la subasta del producto; null si no tiene pujas.
create function moderacion.puja_mas_alta(p_producto_id uuid) returns numeric
language sql stable set search_path = ''
as $$
  select greatest(max(p.monto), max(s.precio_actual) filter (where s.total_pujas > 0))
    from public.subastas s
    left join public.pujas p on p.subasta_id = s.id
   where s.producto_id = p_producto_id;
$$;

revoke all on function moderacion.error_live(text, text), moderacion.bloqueo_live(boolean),
  moderacion.nombre_corto(uuid), moderacion.puja_mas_alta(uuid) from public, anon, authenticated, service_role;

create function public.crear_live(p_titulo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_titulo text := btrim(coalesce(p_titulo, ''));
  v_id uuid;
begin
  if v_error is not null then return v_error; end if;
  if char_length(v_titulo) not between 1 and 80 then
    return moderacion.error_live('TITULO_INVALIDO', 'El título tiene que tener entre 1 y 80 caracteres.');
  end if;
  begin
    insert into public.lives (vendedor_id, titulo) values (auth.uid(), v_titulo) returning id into v_id;
  exception when unique_violation then
    return moderacion.error_live('LIVE_ABIERTO', 'Ya tenés un live sin finalizar.');
  end;
  return jsonb_build_object('ok', true, 'live_id', v_id);
end;
$$;

create function public.iniciar_live(p_live_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(true);
  v_live public.lives%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado <> 'preparando' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya se inició o finalizó.');
  end if;
  update public.lives set estado = 'en_vivo', iniciado_en = clock_timestamp() where id = p_live_id;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.finalizar_live(p_live_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  update public.lives set estado = 'finalizado', finalizado_en = clock_timestamp() where id = p_live_id;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.agregar_producto_live(p_live_id uuid, p_producto_id uuid, p_precio numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
  v_producto public.productos%rowtype;
  v_precio numeric := round(p_precio, 2);
  v_id uuid;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for share;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  select * into v_producto from public.productos where id = p_producto_id and vendedor_id = auth.uid();
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  if v_producto.estado not in ('borrador', 'activo_precio_fijo', 'en_subasta') then
    return moderacion.error_live('PRODUCTO_NO_DISPONIBLE', 'Este producto no está disponible para la venta.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 9999999999.99 then
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if v_precio <= moderacion.puja_mas_alta(p_producto_id) then
    return moderacion.error_live('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.');
  end if;
  begin
    insert into public.live_productos (live_id, producto_id, precio, moneda)
    values (p_live_id, p_producto_id, v_precio, v_producto.moneda)
    returning id into v_id;
  exception when unique_violation then
    return moderacion.error_live('PRODUCTO_REPETIDO', 'El producto ya está en este live.');
  end;
  return jsonb_build_object('ok', true, 'live_producto_id', v_id);
end;
$$;

create function public.actualizar_precio_live(p_live_producto_id uuid, p_precio numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_item public.live_productos%rowtype;
  v_estado_live public.estado_live;
  v_estado_producto public.estado_producto;
  v_precio numeric := round(p_precio, 2);
begin
  if v_error is not null then return v_error; end if;
  select lp.* into v_item from public.live_productos lp
    join public.lives l on l.id = lp.live_id
   where lp.id = p_live_producto_id and l.vendedor_id = auth.uid()
     for update of lp;
  if not found then return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.'); end if;
  select estado into v_estado_live from public.lives where id = v_item.live_id;
  if v_estado_live = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  select estado into v_estado_producto from public.productos where id = v_item.producto_id;
  if v_item.estado = 'vendido' or v_estado_producto in ('vendido', 'vendido_externamente') then
    return moderacion.error_live('PRODUCTO_VENDIDO', 'Este producto ya se vendió.');
  end if;
  if v_item.estado = 'reservado' or v_estado_producto = 'reservado' then
    return moderacion.error_live('PRODUCTO_RESERVADO', 'No podés cambiar el precio mientras está reservado.');
  end if;
  if v_precio is null or v_precio = 'NaN'::numeric or v_precio < 1 or v_precio > 9999999999.99 then
    return moderacion.error_live('PRECIO_INVALIDO', 'Ingresá un precio válido, de al menos 1.');
  end if;
  if v_precio <= moderacion.puja_mas_alta(v_item.producto_id) then
    return moderacion.error_live('PRECIO_NO_SUPERA_PUJA', 'El precio tiene que superar la puja más alta.');
  end if;
  update public.live_productos set precio = v_precio where id = v_item.id;
  return jsonb_build_object('ok', true, 'precio', v_precio);
end;
$$;

create function public.mostrar_producto_live(p_live_id uuid, p_live_producto_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_error jsonb := moderacion.bloqueo_live(false);
  v_live public.lives%rowtype;
begin
  if v_error is not null then return v_error; end if;
  select * into v_live from public.lives where id = p_live_id and vendedor_id = auth.uid() for update;
  if not found then return moderacion.error_live('LIVE_NO_ENCONTRADO', 'Live no encontrado.'); end if;
  if v_live.estado = 'finalizado' then
    return moderacion.error_live('ESTADO_LIVE', 'Este live ya finalizó.');
  end if;
  if p_live_producto_id is not null and not exists (
    select 1 from public.live_productos where id = p_live_producto_id and live_id = p_live_id
  ) then
    return moderacion.error_live('PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
  end if;
  update public.lives set producto_mostrado_id = p_live_producto_id where id = p_live_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.crear_live(text), public.iniciar_live(uuid), public.finalizar_live(uuid),
  public.agregar_producto_live(uuid, uuid, numeric), public.actualizar_precio_live(uuid, numeric),
  public.mostrar_producto_live(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.crear_live(text), public.iniciar_live(uuid), public.finalizar_live(uuid),
  public.agregar_producto_live(uuid, uuid, numeric), public.actualizar_precio_live(uuid, numeric),
  public.mostrar_producto_live(uuid, uuid) to authenticated, service_role;

alter publication supabase_realtime add table public.lives, public.live_productos;
