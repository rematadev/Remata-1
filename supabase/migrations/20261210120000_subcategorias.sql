-- =============================================================================
-- Subcategorías: taxonomía de dos niveles (categoría → subcategoría).
-- Cada producto tiene una subcategoría obligatoria que pertenece a su categoría
-- (FK compuesta). Los productos existentes pasan al "Otros" de su categoría.
-- =============================================================================

create table if not exists public.subcategorias (
  id text primary key,
  categoria_id text not null references public.categorias (id),
  nombre text not null,
  orden smallint not null default 0,
  created_at timestamptz not null default now(),
  unique (categoria_id, id)
);

alter table public.subcategorias enable row level security;
drop policy if exists "subcategorias_select_public" on public.subcategorias;
create policy "subcategorias_select_public" on public.subcategorias
  for select using (true);

insert into public.subcategorias (id, categoria_id, nombre, orden) values
  ('electronica-celulares',             'electronica', 'Celulares', 1),
  ('electronica-accesorios-celulares',  'electronica', 'Accesorios para celulares', 2),
  ('electronica-computadoras',          'electronica', 'Computadoras y laptops', 3),
  ('electronica-tablets',               'electronica', 'Tablets', 4),
  ('electronica-consolas',              'electronica', 'Consolas y videojuegos', 5),
  ('electronica-audio',                 'electronica', 'Audio', 6),
  ('electronica-tv-video',              'electronica', 'TV y video', 7),
  ('electronica-camaras-drones',        'electronica', 'Cámaras y drones', 8),
  ('electronica-relojes-inteligentes',  'electronica', 'Relojes inteligentes', 9),
  ('electronica-otros',                 'electronica', 'Otros', 10),

  ('vehiculos-scooters-bicis-electricas', 'vehiculos', 'Scooters y bicis eléctricas', 1),
  ('vehiculos-repuestos',                 'vehiculos', 'Repuestos y autopartes', 2),
  ('vehiculos-llantas-aros',              'vehiculos', 'Llantas y aros', 3),
  ('vehiculos-accesorios',                'vehiculos', 'Accesorios para vehículos', 4),
  ('vehiculos-otros',                     'vehiculos', 'Otros', 5),

  ('hogar-muebles',                     'hogar', 'Muebles', 1),
  ('hogar-colchones-ropa-cama',         'hogar', 'Colchones y ropa de cama', 2),
  ('hogar-electrodomesticos',           'hogar', 'Electrodomésticos', 3),
  ('hogar-pequenos-electrodomesticos',  'hogar', 'Pequeños electrodomésticos', 4),
  ('hogar-climatizacion',               'hogar', 'Aire acondicionado y ventiladores', 5),
  ('hogar-cocina-menaje',               'hogar', 'Cocina y menaje', 6),
  ('hogar-decoracion-iluminacion',      'hogar', 'Decoración e iluminación', 7),
  ('hogar-jardin-patio',                'hogar', 'Jardín y patio', 8),
  ('hogar-otros',                       'hogar', 'Otros', 9),

  ('ropa-mujer',                  'ropa', 'Ropa de mujer', 1),
  ('ropa-hombre',                 'ropa', 'Ropa de hombre', 2),
  ('ropa-calzado',                'ropa', 'Calzado', 3),
  ('ropa-carteras-mochilas',      'ropa', 'Carteras y mochilas', 4),
  ('ropa-relojes-joyas-lentes',   'ropa', 'Relojes, joyas y lentes', 5),
  ('ropa-belleza',                'ropa', 'Belleza y cuidado personal', 6),
  ('ropa-otros',                  'ropa', 'Otros', 7),

  ('deportes-bicicletas',             'deportes', 'Bicicletas', 1),
  ('deportes-gimnasio-fitness',       'deportes', 'Gimnasio y fitness', 2),
  ('deportes-futbol-equipo',          'deportes', 'Fútbol y deportes de equipo', 3),
  ('deportes-camping-caza-pesca',     'deportes', 'Camping, caza y pesca', 4),
  ('deportes-ropa-calzado-deportivo', 'deportes', 'Ropa y calzado deportivo', 5),
  ('deportes-otros',                  'deportes', 'Otros', 6),

  ('herramientas-electricas',               'herramientas', 'Herramientas eléctricas', 1),
  ('herramientas-manuales',                 'herramientas', 'Herramientas manuales', 2),
  ('herramientas-generadores-compresores',  'herramientas', 'Generadores y compresores', 3),
  ('herramientas-jardineria',               'herramientas', 'Jardinería', 4),
  ('herramientas-construccion-soldadura',   'herramientas', 'Construcción y soldadura', 5),
  ('herramientas-otros',                    'herramientas', 'Otros', 6),

  ('juguetes-juguetes',           'juguetes', 'Juguetes', 1),
  ('juguetes-juegos-mesa',        'juguetes', 'Juegos de mesa', 2),
  ('juguetes-coches-sillas-bebe', 'juguetes', 'Coches y sillas para bebé', 3),
  ('juguetes-muebles-infantiles', 'juguetes', 'Muebles infantiles', 4),
  ('juguetes-ropa-bebe-ninos',    'juguetes', 'Ropa de bebé y niños', 5),
  ('juguetes-otros',              'juguetes', 'Otros', 6),

  ('libros-escolares-universitarios', 'libros', 'Escolares y universitarios', 1),
  ('libros-literatura',               'libros', 'Literatura y novelas', 2),
  ('libros-infantiles-comics',        'libros', 'Infantiles y cómics', 3),
  ('libros-utiles-oficina',           'libros', 'Útiles y oficina', 4),
  ('libros-otros',                    'libros', 'Otros', 5),

  ('mascotas-alimento',               'mascotas', 'Alimento', 1),
  ('mascotas-accesorios-juguetes',    'mascotas', 'Accesorios y juguetes', 2),
  ('mascotas-camas-transportadoras',  'mascotas', 'Camas, casas y transportadoras', 3),
  ('mascotas-peceras-acuarios',       'mascotas', 'Peceras y acuarios', 4),
  ('mascotas-otros',                  'mascotas', 'Otros', 5),

  ('otros-instrumentos-musicales',        'otros', 'Instrumentos musicales', 1),
  ('otros-coleccionables-antiguedades',   'otros', 'Coleccionables y antigüedades', 2),
  ('otros-arte-manualidades',             'otros', 'Arte y manualidades', 3),
  ('otros-otros',                         'otros', 'Otros', 4)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- productos.subcategoria_id: backfill a "<categoria>-otros", luego obligatoria.
-- El trigger de updated_at se suspende para que el backfill no cuente como
-- actividad del producto (archivado por inactividad).
-- ---------------------------------------------------------------------------
alter table public.productos add column if not exists subcategoria_id text;

alter table public.productos disable trigger set_productos_updated_at;
update public.productos
   set subcategoria_id = categoria_id || '-otros'
 where subcategoria_id is null;
alter table public.productos enable trigger set_productos_updated_at;

alter table public.productos alter column subcategoria_id set not null;

do $$
begin
  alter table public.productos
    add constraint productos_subcategoria_fk
    foreign key (categoria_id, subcategoria_id)
    references public.subcategorias (categoria_id, id);
exception when duplicate_object then null;
end $$;

create index if not exists productos_subcategoria_id_idx on public.productos (subcategoria_id);
