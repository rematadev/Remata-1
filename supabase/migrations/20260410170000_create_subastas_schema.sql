-- =============================================================================
-- Migración: categorías, productos, subastas, pujas
-- Incluye la función procesar_puja() para pujas atómicas con extensión de timer
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Categorías (10 categorías bolivianas fijas)
-- ---------------------------------------------------------------------------
create table if not exists public.categorias (
  id text primary key,
  nombre text not null,
  icono text not null default '',
  orden smallint not null default 0,
  created_at timestamptz not null default now()
);

insert into public.categorias (id, nombre, icono, orden) values
  ('electronica',     'Electrónica',           '📱', 1),
  ('vehiculos',       'Vehículos y motos',     '🚗', 2),
  ('hogar',           'Hogar y muebles',       '🛋️', 3),
  ('ropa',            'Ropa y accesorios',     '👕', 4),
  ('deportes',        'Deportes y aire libre', '⚽', 5),
  ('herramientas',    'Herramientas',          '🔧', 6),
  ('juguetes',        'Juguetes y niños',      '🧸', 7),
  ('libros',          'Libros y educación',    '📚', 8),
  ('mascotas',        'Mascotas',              '🐕', 9),
  ('otros',           'Otros',                 '📦', 10)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.condicion_producto as enum (
    'nuevo_con_etiqueta',
    'nuevo_sin_etiqueta',
    'como_nuevo',
    'buen_estado',
    'aceptable',
    'para_reparar'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.estado_producto as enum (
    'borrador',
    'activo_precio_fijo',
    'en_subasta',
    'reservado',
    'vendido',
    'vendido_externamente',
    'archivado',
    'pausado'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.estado_subasta as enum (
    'programada',
    'activa',
    'finalizada',
    'cancelada'
  );
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Productos
-- ---------------------------------------------------------------------------
create table if not exists public.productos (
  id uuid primary key default extensions.gen_random_uuid(),
  tienda_id uuid not null references public.tiendas (id) on delete cascade,
  vendedor_id uuid not null references public.usuarios (id) on delete cascade,
  categoria_id text not null references public.categorias (id),
  titulo text not null,
  descripcion text not null default '',
  condicion public.condicion_producto not null,
  estado public.estado_producto not null default 'borrador',
  precio_base numeric(12, 2) not null,
  moneda text not null default 'BOB',
  fotos jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint productos_titulo_chk check (char_length(btrim(titulo)) between 5 and 120),
  constraint productos_precio_base_chk check (precio_base >= 1),
  constraint productos_fotos_array_chk check (jsonb_typeof(fotos) = 'array')
);

create index if not exists productos_tienda_id_idx on public.productos (tienda_id);
create index if not exists productos_vendedor_id_idx on public.productos (vendedor_id);
create index if not exists productos_categoria_id_idx on public.productos (categoria_id);
create index if not exists productos_estado_idx on public.productos (estado);

drop trigger if exists set_productos_updated_at on public.productos;
create trigger set_productos_updated_at
before update on public.productos
for each row
execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Subastas
-- ---------------------------------------------------------------------------
create table if not exists public.subastas (
  id uuid primary key default extensions.gen_random_uuid(),
  producto_id uuid not null references public.productos (id) on delete cascade,
  vendedor_id uuid not null references public.usuarios (id) on delete cascade,
  estado public.estado_subasta not null default 'programada',

  precio_actual numeric(12, 2) not null,
  precio_reserva numeric(12, 2),
  incremento_minimo numeric(12, 2) not null default 5.00,
  moneda text not null default 'BOB',

  total_pujas integer not null default 0,
  ganador_id uuid references public.usuarios (id),

  inicia_en timestamptz not null,
  finaliza_en timestamptz not null,
  finalizada_real_en timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint subastas_producto_key unique (producto_id),
  constraint subastas_precio_actual_chk check (precio_actual >= 1),
  constraint subastas_incremento_minimo_chk check (incremento_minimo >= 1),
  constraint subastas_fechas_chk check (finaliza_en > inicia_en)
);

create index if not exists subastas_vendedor_id_idx on public.subastas (vendedor_id);
create index if not exists subastas_estado_idx on public.subastas (estado);
create index if not exists subastas_finaliza_en_idx on public.subastas (finaliza_en);

drop trigger if exists set_subastas_updated_at on public.subastas;
create trigger set_subastas_updated_at
before update on public.subastas
for each row
execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Pujas
-- ---------------------------------------------------------------------------
create table if not exists public.pujas (
  id uuid primary key default extensions.gen_random_uuid(),
  subasta_id uuid not null references public.subastas (id) on delete cascade,
  comprador_id uuid not null references public.usuarios (id) on delete cascade,
  monto numeric(12, 2) not null,
  created_at timestamptz not null default now(),

  constraint pujas_monto_chk check (monto >= 1)
);

create index if not exists pujas_subasta_id_idx on public.pujas (subasta_id);
create index if not exists pujas_comprador_id_idx on public.pujas (comprador_id);
create index if not exists pujas_created_at_idx on public.pujas (created_at desc);

-- ---------------------------------------------------------------------------
-- 6. Función procesar_puja() — atómica, con extensión de timer
--
-- Reglas de negocio implementadas:
--   • El vendedor NO puede pujar en su propia subasta (SU-05)
--   • El monto debe superar precio_actual + incremento_minimo
--   • Si quedan < 2 minutos, el timer se extiende 2 minutos (SU-04)
--   • Actualiza precio_actual, total_pujas, ganador_id atómicamente
--   • Retorna jsonb { ok, error?, puja_id?, precio_actual?, finaliza_en? }
-- ---------------------------------------------------------------------------
create or replace function public.procesar_puja(
  p_subasta_id uuid,
  p_comprador_id uuid,
  p_monto numeric
)
returns jsonb
language plpgsql
as $$
declare
  v_subasta record;
  v_puja_id uuid;
  v_nueva_finaliza_en timestamptz;
  v_extendio boolean := false;
begin
  -- Bloqueo exclusivo de la subasta para concurrencia
  select *
    into v_subasta
    from public.subastas
   where id = p_subasta_id
     for update;

  if v_subasta is null then
    return jsonb_build_object('ok', false, 'error', 'Subasta no encontrada.');
  end if;

  -- Solo subastas activas
  if v_subasta.estado != 'activa' then
    return jsonb_build_object('ok', false, 'error', 'Esta subasta no está activa.');
  end if;

  -- Verificar que no expiró
  if now() > v_subasta.finaliza_en then
    return jsonb_build_object('ok', false, 'error', 'Esta subasta ya terminó.');
  end if;

  -- El vendedor no puede pujar en su propia subasta
  if p_comprador_id = v_subasta.vendedor_id then
    return jsonb_build_object('ok', false, 'error', 'No podés pujar en tu propia subasta.');
  end if;

  -- Monto debe superar precio_actual + incremento_minimo
  if p_monto < (v_subasta.precio_actual + v_subasta.incremento_minimo) then
    return jsonb_build_object(
      'ok', false,
      'error', format(
        'Tu puja debe ser al menos Bs %s (precio actual %s + incremento mínimo %s).',
        (v_subasta.precio_actual + v_subasta.incremento_minimo)::text,
        v_subasta.precio_actual::text,
        v_subasta.incremento_minimo::text
      )
    );
  end if;

  -- Insertar la puja
  insert into public.pujas (subasta_id, comprador_id, monto)
  values (p_subasta_id, p_comprador_id, p_monto)
  returning id into v_puja_id;

  -- Extensión de timer: si quedan menos de 2 minutos, extender 2 minutos
  v_nueva_finaliza_en := v_subasta.finaliza_en;

  if (v_subasta.finaliza_en - now()) < interval '2 minutes' then
    v_nueva_finaliza_en := now() + interval '2 minutes';
    v_extendio := true;
  end if;

  -- Actualizar subasta atómicamente
  update public.subastas
     set precio_actual = p_monto,
         total_pujas = total_pujas + 1,
         ganador_id = p_comprador_id,
         finaliza_en = v_nueva_finaliza_en
   where id = p_subasta_id;

  return jsonb_build_object(
    'ok', true,
    'puja_id', v_puja_id,
    'precio_actual', p_monto,
    'finaliza_en', v_nueva_finaliza_en,
    'timer_extendido', v_extendio
  );
end;
$$;

comment on function public.procesar_puja(uuid, uuid, numeric) is
'Procesa una puja atómicamente: valida reglas de negocio, inserta la puja, actualiza precio y extiende timer si es último minuto.';

-- ---------------------------------------------------------------------------
-- 7. Row Level Security
-- ---------------------------------------------------------------------------

-- Categorías: lectura pública
alter table public.categorias enable row level security;
create policy "categorias_select_public" on public.categorias
  for select using (true);

-- Productos: lectura pública, escritura solo del vendedor
alter table public.productos enable row level security;
create policy "productos_select_public" on public.productos
  for select using (true);
create policy "productos_insert_vendedor" on public.productos
  for insert with check (auth.uid() = vendedor_id);
create policy "productos_update_vendedor" on public.productos
  for update using (auth.uid() = vendedor_id);

-- Subastas: lectura pública, escritura solo del vendedor
alter table public.subastas enable row level security;
create policy "subastas_select_public" on public.subastas
  for select using (true);
create policy "subastas_insert_vendedor" on public.subastas
  for insert with check (auth.uid() = vendedor_id);
create policy "subastas_update_vendedor" on public.subastas
  for update using (auth.uid() = vendedor_id);

-- Pujas: lectura pública, inserción solo de usuarios autenticados
alter table public.pujas enable row level security;
create policy "pujas_select_public" on public.pujas
  for select using (true);
create policy "pujas_insert_authenticated" on public.pujas
  for insert with check (auth.uid() = comprador_id);

-- ---------------------------------------------------------------------------
-- 8. Habilitar Realtime para subastas y pujas
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.subastas;
alter publication supabase_realtime add table public.pujas;
