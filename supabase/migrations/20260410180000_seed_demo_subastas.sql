-- =============================================================================
-- Seed: datos de demo para el feed de subastas
-- Crea un usuario vendedor demo, su tienda, 5 productos y 5 subastas activas
-- con pujas variadas para que el feed se vea con vida.
--
-- IMPORTANTE: el usuario demo usa un UUID fijo que NO está en auth.users.
-- Para que funcione con RLS, primero deshabilitamos RLS temporalmente
-- en las tablas afectadas, insertamos, y luego la re-habilitamos.
-- Esto es SOLO para seed de desarrollo.
-- =============================================================================

-- Desactivar RLS temporalmente para seed
alter table public.usuarios disable row level security;
alter table public.tiendas disable row level security;
alter table public.productos disable row level security;
alter table public.subastas disable row level security;
alter table public.pujas disable row level security;

-- ---------------------------------------------------------------------------
-- 1. Usuario vendedor demo + tienda
-- ---------------------------------------------------------------------------
do $$
declare
  v_vendedor_id uuid := 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeee0001';
  v_comprador1_id uuid := 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeee0002';
  v_comprador2_id uuid := 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeee0003';
  v_comprador3_id uuid := 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeee0004';
  v_tienda_id uuid;
  v_prod1 uuid;
  v_prod2 uuid;
  v_prod3 uuid;
  v_prod4 uuid;
  v_prod5 uuid;
  v_sub1 uuid;
  v_sub2 uuid;
  v_sub3 uuid;
  v_sub4 uuid;
  v_sub5 uuid;
begin
  -- usuarios.id references auth.users, so a fresh database (supabase db reset)
  -- needs the demo auth rows first. No-op where they already exist.
  insert into auth.users (id, email)
  values
    (v_vendedor_id, 'demo-vendedor@remata.local'),
    (v_comprador1_id, 'demo-comprador1@remata.local'),
    (v_comprador2_id, 'demo-comprador2@remata.local'),
    (v_comprador3_id, 'demo-comprador3@remata.local')
  on conflict (id) do nothing;

  -- Insertar usuarios (vendedor + 3 compradores)
  insert into public.usuarios (id, telefono, nombre_completo, es_vendedor)
  values
    (v_vendedor_id, '70001111', 'Carlos Mendoza', true),
    (v_comprador1_id, '70002222', 'María López', false),
    (v_comprador2_id, '70003333', 'Juan Rojas', false),
    (v_comprador3_id, '70004444', 'Ana Gutiérrez', false)
  on conflict (id) do nothing;

  -- Insertar tienda
  insert into public.tiendas (usuario_id, slug)
  values (v_vendedor_id, 'carlos-tech')
  on conflict (usuario_id) do nothing
  returning id into v_tienda_id;

  -- Si ya existía, traer el id
  if v_tienda_id is null then
    select id into v_tienda_id from public.tiendas where usuario_id = v_vendedor_id;
  end if;

  -- ---------------------------------------------------------------------------
  -- 2. Productos
  -- ---------------------------------------------------------------------------
  insert into public.productos (id, tienda_id, vendedor_id, categoria_id, titulo, descripcion, condicion, estado, precio_base, fotos)
  values
    (extensions.gen_random_uuid(), v_tienda_id, v_vendedor_id, 'electronica',
     'iPhone 14 Pro Max 256GB',
     'iPhone 14 Pro Max en perfecto estado, batería al 94%, viene con caja original, cargador y funda. Liberado para cualquier operador. Usado 8 meses.',
     'como_nuevo', 'en_subasta', 3500,
     '[]'::jsonb),
    (extensions.gen_random_uuid(), v_tienda_id, v_vendedor_id, 'electronica',
     'MacBook Air M2 2023 8GB/256GB',
     'MacBook Air M2 en excelente estado, apenas usada para trabajo de oficina. Incluye cargador original y funda protectora. Sin marcas ni rayones.',
     'como_nuevo', 'en_subasta', 5800,
     '[]'::jsonb),
    (extensions.gen_random_uuid(), v_tienda_id, v_vendedor_id, 'deportes',
     'Bicicleta Trek Marlin 7 Aro 29',
     'Bicicleta de montaña Trek Marlin 7 rodado 29, cuadro talla M. Shimano Deore 1x10. Frenos hidráulicos. Perfecta para trails en SCZ.',
     'buen_estado', 'en_subasta', 4200,
     '[]'::jsonb),
    (extensions.gen_random_uuid(), v_tienda_id, v_vendedor_id, 'hogar',
     'Sofá esquinero 3 cuerpos gris',
     'Sofá esquinero de 3 cuerpos en tela gris, excelente estado. Medidas: 2.80m x 1.60m. Solo 1 año de uso, sin manchas. Incluye 4 cojines decorativos.',
     'buen_estado', 'en_subasta', 2800,
     '[]'::jsonb),
    (extensions.gen_random_uuid(), v_tienda_id, v_vendedor_id, 'electronica',
     'PS5 Digital + 2 mandos + 5 juegos',
     'PlayStation 5 edición digital con 2 controles DualSense y 5 juegos digitales (FIFA 25, GTA V, Spider-Man 2, God of War Ragnarök, Horizon). Actualizada.',
     'nuevo_sin_etiqueta', 'en_subasta', 2500,
     '[]'::jsonb);

  -- Necesitamos los 5 IDs, traerlos por orden de creación
  select id into v_prod1 from public.productos where vendedor_id = v_vendedor_id and titulo like 'iPhone%' limit 1;
  select id into v_prod2 from public.productos where vendedor_id = v_vendedor_id and titulo like 'MacBook%' limit 1;
  select id into v_prod3 from public.productos where vendedor_id = v_vendedor_id and titulo like 'Bicicleta%' limit 1;
  select id into v_prod4 from public.productos where vendedor_id = v_vendedor_id and titulo like 'Sofá%' limit 1;
  select id into v_prod5 from public.productos where vendedor_id = v_vendedor_id and titulo like 'PS5%' limit 1;

  -- ---------------------------------------------------------------------------
  -- 3. Subastas activas con distintos niveles de urgencia
  -- ---------------------------------------------------------------------------
  -- Subasta 1: termina en 3 minutos (zona caliente 🔥)
  insert into public.subastas (producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en, total_pujas)
  values (v_prod1, v_vendedor_id, 'activa', 4200, 50, now() - interval '2 hours', now() + interval '3 minutes', 4)
  returning id into v_sub1;

  -- Subasta 2: termina en 45 minutos
  insert into public.subastas (producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en, total_pujas)
  values (v_prod2, v_vendedor_id, 'activa', 6200, 100, now() - interval '5 hours', now() + interval '45 minutes', 3)
  returning id into v_sub2;

  -- Subasta 3: termina en 3 horas
  insert into public.subastas (producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en, total_pujas)
  values (v_prod3, v_vendedor_id, 'activa', 4600, 100, now() - interval '1 day', now() + interval '3 hours', 2)
  returning id into v_sub3;

  -- Subasta 4: termina en 1 día
  insert into public.subastas (producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en, total_pujas)
  values (v_prod4, v_vendedor_id, 'activa', 2800, 50, now() - interval '12 hours', now() + interval '1 day', 0)
  returning id into v_sub4;

  -- Subasta 5: termina en 8 minutos (urgencia alta)
  insert into public.subastas (producto_id, vendedor_id, estado, precio_actual, incremento_minimo, inicia_en, finaliza_en, total_pujas)
  values (v_prod5, v_vendedor_id, 'activa', 3100, 50, now() - interval '3 hours', now() + interval '8 minutes', 5)
  returning id into v_sub5;

  -- ---------------------------------------------------------------------------
  -- 4. Pujas de demo (simulan actividad real)
  -- ---------------------------------------------------------------------------
  -- iPhone (4 pujas)
  insert into public.pujas (subasta_id, comprador_id, monto, created_at) values
    (v_sub1, v_comprador1_id, 3600, now() - interval '90 minutes'),
    (v_sub1, v_comprador2_id, 3800, now() - interval '60 minutes'),
    (v_sub1, v_comprador3_id, 4000, now() - interval '30 minutes'),
    (v_sub1, v_comprador1_id, 4200, now() - interval '5 minutes');

  -- MacBook (3 pujas)
  insert into public.pujas (subasta_id, comprador_id, monto, created_at) values
    (v_sub2, v_comprador2_id, 5900, now() - interval '3 hours'),
    (v_sub2, v_comprador3_id, 6000, now() - interval '2 hours'),
    (v_sub2, v_comprador1_id, 6200, now() - interval '45 minutes');

  -- Bicicleta (2 pujas)
  insert into public.pujas (subasta_id, comprador_id, monto, created_at) values
    (v_sub3, v_comprador1_id, 4300, now() - interval '12 hours'),
    (v_sub3, v_comprador3_id, 4600, now() - interval '4 hours');

  -- Sofá: sin pujas aún (precio base)

  -- PS5 (5 pujas)
  insert into public.pujas (subasta_id, comprador_id, monto, created_at) values
    (v_sub5, v_comprador2_id, 2600, now() - interval '2 hours'),
    (v_sub5, v_comprador1_id, 2700, now() - interval '90 minutes'),
    (v_sub5, v_comprador3_id, 2850, now() - interval '60 minutes'),
    (v_sub5, v_comprador2_id, 2950, now() - interval '30 minutes'),
    (v_sub5, v_comprador1_id, 3100, now() - interval '10 minutes');

  -- Actualizar ganadores
  update public.subastas set ganador_id = v_comprador1_id where id = v_sub1;
  update public.subastas set ganador_id = v_comprador1_id where id = v_sub2;
  update public.subastas set ganador_id = v_comprador3_id where id = v_sub3;
  update public.subastas set ganador_id = v_comprador1_id where id = v_sub5;

end $$;

-- Re-activar RLS
alter table public.usuarios enable row level security;
alter table public.tiendas enable row level security;
alter table public.productos enable row level security;
alter table public.subastas enable row level security;
alter table public.pujas enable row level security;
