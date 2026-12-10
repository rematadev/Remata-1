/**
 * Catálogo de categorías y subcategorías (fuente de verdad en TS).
 * Tiene que coincidir con el seed de `categorias` y `subcategorias` en Supabase.
 * Los ids de subcategoría son `<categoria_id>-<slug>` y "Otros" va último en cada categoría.
 */
export const CATEGORIAS = [
  {
    id: 'electronica',
    nombre: 'Electrónica',
    icono: '📱',
    orden: 1,
    subcategorias: [
      { id: 'electronica-celulares', nombre: 'Celulares', orden: 1 },
      { id: 'electronica-accesorios-celulares', nombre: 'Accesorios para celulares', orden: 2 },
      { id: 'electronica-computadoras', nombre: 'Computadoras y laptops', orden: 3 },
      { id: 'electronica-tablets', nombre: 'Tablets', orden: 4 },
      { id: 'electronica-consolas', nombre: 'Consolas y videojuegos', orden: 5 },
      { id: 'electronica-audio', nombre: 'Audio', orden: 6 },
      { id: 'electronica-tv-video', nombre: 'TV y video', orden: 7 },
      { id: 'electronica-camaras-drones', nombre: 'Cámaras y drones', orden: 8 },
      { id: 'electronica-relojes-inteligentes', nombre: 'Relojes inteligentes', orden: 9 },
      { id: 'electronica-otros', nombre: 'Otros', orden: 10 },
    ],
  },
  {
    id: 'vehiculos',
    nombre: 'Vehículos y motos',
    icono: '🚗',
    orden: 2,
    subcategorias: [
      { id: 'vehiculos-scooters-bicis-electricas', nombre: 'Scooters y bicis eléctricas', orden: 1 },
      { id: 'vehiculos-repuestos', nombre: 'Repuestos y autopartes', orden: 2 },
      { id: 'vehiculos-llantas-aros', nombre: 'Llantas y aros', orden: 3 },
      { id: 'vehiculos-accesorios', nombre: 'Accesorios para vehículos', orden: 4 },
      { id: 'vehiculos-otros', nombre: 'Otros', orden: 5 },
    ],
  },
  {
    id: 'hogar',
    nombre: 'Hogar y muebles',
    icono: '🛋️',
    orden: 3,
    subcategorias: [
      { id: 'hogar-muebles', nombre: 'Muebles', orden: 1 },
      { id: 'hogar-colchones-ropa-cama', nombre: 'Colchones y ropa de cama', orden: 2 },
      { id: 'hogar-electrodomesticos', nombre: 'Electrodomésticos', orden: 3 },
      { id: 'hogar-pequenos-electrodomesticos', nombre: 'Pequeños electrodomésticos', orden: 4 },
      { id: 'hogar-climatizacion', nombre: 'Aire acondicionado y ventiladores', orden: 5 },
      { id: 'hogar-cocina-menaje', nombre: 'Cocina y menaje', orden: 6 },
      { id: 'hogar-decoracion-iluminacion', nombre: 'Decoración e iluminación', orden: 7 },
      { id: 'hogar-jardin-patio', nombre: 'Jardín y patio', orden: 8 },
      { id: 'hogar-otros', nombre: 'Otros', orden: 9 },
    ],
  },
  {
    id: 'ropa',
    nombre: 'Ropa y accesorios',
    icono: '👕',
    orden: 4,
    subcategorias: [
      { id: 'ropa-mujer', nombre: 'Ropa de mujer', orden: 1 },
      { id: 'ropa-hombre', nombre: 'Ropa de hombre', orden: 2 },
      { id: 'ropa-calzado', nombre: 'Calzado', orden: 3 },
      { id: 'ropa-carteras-mochilas', nombre: 'Carteras y mochilas', orden: 4 },
      { id: 'ropa-relojes-joyas-lentes', nombre: 'Relojes, joyas y lentes', orden: 5 },
      { id: 'ropa-belleza', nombre: 'Belleza y cuidado personal', orden: 6 },
      { id: 'ropa-otros', nombre: 'Otros', orden: 7 },
    ],
  },
  {
    id: 'deportes',
    nombre: 'Deportes y aire libre',
    icono: '⚽',
    orden: 5,
    subcategorias: [
      { id: 'deportes-bicicletas', nombre: 'Bicicletas', orden: 1 },
      { id: 'deportes-gimnasio-fitness', nombre: 'Gimnasio y fitness', orden: 2 },
      { id: 'deportes-futbol-equipo', nombre: 'Fútbol y deportes de equipo', orden: 3 },
      { id: 'deportes-camping-caza-pesca', nombre: 'Camping, caza y pesca', orden: 4 },
      { id: 'deportes-ropa-calzado-deportivo', nombre: 'Ropa y calzado deportivo', orden: 5 },
      { id: 'deportes-otros', nombre: 'Otros', orden: 6 },
    ],
  },
  {
    id: 'herramientas',
    nombre: 'Herramientas',
    icono: '🔧',
    orden: 6,
    subcategorias: [
      { id: 'herramientas-electricas', nombre: 'Herramientas eléctricas', orden: 1 },
      { id: 'herramientas-manuales', nombre: 'Herramientas manuales', orden: 2 },
      { id: 'herramientas-generadores-compresores', nombre: 'Generadores y compresores', orden: 3 },
      { id: 'herramientas-jardineria', nombre: 'Jardinería', orden: 4 },
      { id: 'herramientas-construccion-soldadura', nombre: 'Construcción y soldadura', orden: 5 },
      { id: 'herramientas-otros', nombre: 'Otros', orden: 6 },
    ],
  },
  {
    id: 'juguetes',
    nombre: 'Juguetes y niños',
    icono: '🧸',
    orden: 7,
    subcategorias: [
      { id: 'juguetes-juguetes', nombre: 'Juguetes', orden: 1 },
      { id: 'juguetes-juegos-mesa', nombre: 'Juegos de mesa', orden: 2 },
      { id: 'juguetes-coches-sillas-bebe', nombre: 'Coches y sillas para bebé', orden: 3 },
      { id: 'juguetes-muebles-infantiles', nombre: 'Muebles infantiles', orden: 4 },
      { id: 'juguetes-ropa-bebe-ninos', nombre: 'Ropa de bebé y niños', orden: 5 },
      { id: 'juguetes-otros', nombre: 'Otros', orden: 6 },
    ],
  },
  {
    id: 'libros',
    nombre: 'Libros y educación',
    icono: '📚',
    orden: 8,
    subcategorias: [
      { id: 'libros-escolares-universitarios', nombre: 'Escolares y universitarios', orden: 1 },
      { id: 'libros-literatura', nombre: 'Literatura y novelas', orden: 2 },
      { id: 'libros-infantiles-comics', nombre: 'Infantiles y cómics', orden: 3 },
      { id: 'libros-utiles-oficina', nombre: 'Útiles y oficina', orden: 4 },
      { id: 'libros-otros', nombre: 'Otros', orden: 5 },
    ],
  },
  {
    id: 'mascotas',
    nombre: 'Mascotas',
    icono: '🐕',
    orden: 9,
    subcategorias: [
      { id: 'mascotas-alimento', nombre: 'Alimento', orden: 1 },
      { id: 'mascotas-accesorios-juguetes', nombre: 'Accesorios y juguetes', orden: 2 },
      { id: 'mascotas-camas-transportadoras', nombre: 'Camas, casas y transportadoras', orden: 3 },
      { id: 'mascotas-peceras-acuarios', nombre: 'Peceras y acuarios', orden: 4 },
      { id: 'mascotas-otros', nombre: 'Otros', orden: 5 },
    ],
  },
  {
    id: 'otros',
    nombre: 'Otros',
    icono: '📦',
    orden: 10,
    subcategorias: [
      { id: 'otros-instrumentos-musicales', nombre: 'Instrumentos musicales', orden: 1 },
      { id: 'otros-coleccionables-antiguedades', nombre: 'Coleccionables y antigüedades', orden: 2 },
      { id: 'otros-arte-manualidades', nombre: 'Arte y manualidades', orden: 3 },
      { id: 'otros-otros', nombre: 'Otros', orden: 4 },
    ],
  },
] as const;

export type CategoriaCatalogo = (typeof CATEGORIAS)[number];
export type CategoriaId = CategoriaCatalogo['id'];
export type SubcategoriaCatalogo = CategoriaCatalogo['subcategorias'][number];
export type SubcategoriaId = SubcategoriaCatalogo['id'];

/** Subcategoría con el id de su categoría padre. */
export type SubcategoriaConCategoria = SubcategoriaCatalogo & { categoriaId: CategoriaId };

const SUBCATEGORIAS_PLANAS: readonly SubcategoriaConCategoria[] = CATEGORIAS.flatMap((categoria) =>
  categoria.subcategorias.map((subcategoria) => ({ ...subcategoria, categoriaId: categoria.id })),
);

const SUBCATEGORIA_POR_ID = new Map<string, SubcategoriaConCategoria>(
  SUBCATEGORIAS_PLANAS.map((subcategoria) => [subcategoria.id, subcategoria]),
);

/** Ids de categoría en orden; tupla no vacía para `z.enum`. */
export const CATEGORIA_IDS = CATEGORIAS.map((categoria) => categoria.id) as [CategoriaId, ...CategoriaId[]];

/** Ids de subcategoría en orden; tupla no vacía para `z.enum`. */
export const SUBCATEGORIA_IDS = SUBCATEGORIAS_PLANAS.map((subcategoria) => subcategoria.id) as [
  SubcategoriaId,
  ...SubcategoriaId[],
];

export function esCategoriaId(id: string): id is CategoriaId {
  return CATEGORIAS.some((categoria) => categoria.id === id);
}

/** Subcategorías de una categoría, en orden ("Otros" al final). Vacío si la categoría no existe. */
export function getSubcategorias(categoriaId: string): readonly SubcategoriaCatalogo[] {
  return CATEGORIAS.find((categoria) => categoria.id === categoriaId)?.subcategorias ?? [];
}

export function getSubcategoria(id: string): SubcategoriaConCategoria | undefined {
  return SUBCATEGORIA_POR_ID.get(id);
}

/** true solo si la subcategoría existe y pertenece a esa categoría. */
export function esSubcategoriaDe(categoriaId: string, subcategoriaId: string): boolean {
  return getSubcategoria(subcategoriaId)?.categoriaId === categoriaId;
}
