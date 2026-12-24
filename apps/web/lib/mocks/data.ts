/**
 * Mock data para visualizar la app sin Supabase.
 * Solo se usa cuando hasSupabaseEnv() === false.
 *
 * Fotos: usamos picsum.photos con seeds fijos para que sean estables.
 */

import type {
  SubastaFeedItem, SubastaDetalle, PujaItem, TiendaPublica,
  VendedorStats, OrdenDetalle, ReputacionResumen, CalificacionItem,
  ReputacionCompacta, OrdenLive, AvisoPostor,
} from '@/lib/subastas/types';
import { calcularInsignia } from '@/lib/subastas/types';
import { calcularComision } from '@/lib/subastas/ordenes';
import type { CondicionProducto, EstadoSubasta } from '@/lib/supabase/types';
import type { CategoriaId, SubcategoriaId } from '@/lib/categorias/catalogo';
import type { CurrentUserLookup } from '@/lib/types/auth';

// ─── Helpers ────────────────────────────────────────────────────────────────

function horasDesdeAhora(horas: number): string {
  return new Date(Date.now() + horas * 60 * 60 * 1000).toISOString();
}

function horasAtras(horas: number): string {
  return new Date(Date.now() - horas * 60 * 60 * 1000).toISOString();
}

function foto(seed: number, w = 600, h = 450): string {
  return `https://picsum.photos/seed/remata${seed}/${w}/${h}`;
}

// ─── Vendedores mock ────────────────────────────────────────────────────────

const VENDEDORES = {
  carlos: { id: 'mock-vendedor-001', nombreCompleto: 'Carlos Mendoza', tiendaSlug: 'carlos-tech' },
  lucia: { id: 'mock-vendedor-002', nombreCompleto: 'Lucía Fernández', tiendaSlug: 'lucy-fashion' },
  jorge: { id: 'mock-vendedor-003', nombreCompleto: 'Jorge Mamani', tiendaSlug: 'jorge-deportes' },
  andrea: { id: 'mock-vendedor-004', nombreCompleto: 'Andrea Quispe', tiendaSlug: 'andrea-hogar' },
  miguel: { id: 'mock-vendedor-005', nombreCompleto: 'Miguel Rojas', tiendaSlug: 'migue-autos' },
} as const;

// ─── Subastas mock ──────────────────────────────────────────────────────────

function crearSubasta(overrides: {
  id: string;
  titulo: string;
  condicion: CondicionProducto;
  categoriaId: CategoriaId;
  subcategoriaId: SubcategoriaId;
  precioActual: number;
  precioBase?: number;
  incrementoMinimo?: number;
  totalPujas: number;
  estado: EstadoSubasta;
  finalizaEnHoras: number;
  iniciaEnHorasAtras?: number;
  vendedor: typeof VENDEDORES[keyof typeof VENDEDORES];
  fotoSeed: number;
  descripcion?: string;
  ganadorId?: string | null;
  vendidaEnLive?: boolean;
}): SubastaFeedItem & { _detalle: { descripcion: string; precioBase: number; ganadorId: string | null; precioReserva: number | null; vendidaEnLive?: boolean } } {
  return {
    id: overrides.id,
    estado: overrides.estado,
    precioActual: overrides.precioActual,
    incrementoMinimo: overrides.incrementoMinimo ?? 10,
    moneda: 'BOB',
    totalPujas: overrides.totalPujas,
    iniciaEn: horasAtras(overrides.iniciaEnHorasAtras ?? 6),
    finalizaEn: overrides.estado === 'finalizada'
      ? horasAtras(Math.abs(overrides.finalizaEnHoras))
      : horasDesdeAhora(overrides.finalizaEnHoras),
    producto: {
      id: `mock-prod-${overrides.id}`,
      titulo: overrides.titulo,
      condicion: overrides.condicion,
      fotos: [foto(overrides.fotoSeed), foto(overrides.fotoSeed + 100)],
      categoriaId: overrides.categoriaId,
      subcategoriaId: overrides.subcategoriaId,
    },
    vendedor: overrides.vendedor,
    _detalle: {
      descripcion: overrides.descripcion ?? `Producto en ${overrides.condicion.replace(/_/g, ' ')}. Entrega en Santa Cruz.`,
      precioBase: overrides.precioBase ?? Math.round(overrides.precioActual * 0.6),
      ganadorId: overrides.ganadorId ?? null,
      precioReserva: null,
      vendidaEnLive: overrides.vendidaEnLive,
    },
  };
}

const MOCK_SUBASTAS_RAW = [
  // ── Electrónica ────────────────────────────────────
  crearSubasta({
    id: 'mock-sub-001',
    titulo: 'iPhone 15 Pro Max 256GB — Batería 96%',
    condicion: 'como_nuevo',
    categoriaId: 'electronica',
    subcategoriaId: 'electronica-celulares',
    precioActual: 4800,
    precioBase: 3500,
    incrementoMinimo: 50,
    totalPujas: 12,
    estado: 'activa',
    finalizaEnHoras: 0.05, // 3 minutos — zona caliente 🔥
    iniciaEnHorasAtras: 4,
    vendedor: VENDEDORES.carlos,
    fotoSeed: 10,
    descripcion: 'iPhone 15 Pro Max perfecto estado. Batería al 96%, viene con caja original, cargador USB-C y funda Spigen. Liberado para cualquier operador. Usado 6 meses.',
  }),
  crearSubasta({
    id: 'mock-sub-002',
    titulo: 'MacBook Air M2 2023 — 8GB/512GB Midnight',
    condicion: 'como_nuevo',
    categoriaId: 'electronica',
    subcategoriaId: 'electronica-computadoras',
    precioActual: 6800,
    precioBase: 5500,
    incrementoMinimo: 100,
    totalPujas: 8,
    estado: 'activa',
    finalizaEnHoras: 0.75, // 45 min
    vendedor: VENDEDORES.carlos,
    fotoSeed: 20,
    descripcion: 'MacBook Air M2 Midnight 512GB. Impecable, usada solo para diseño gráfico en oficina. 47 ciclos de carga. Incluye cargador original y funda de cuero.',
  }),
  crearSubasta({
    id: 'mock-sub-003',
    titulo: 'PS5 Slim Digital + 2 mandos + 8 juegos',
    condicion: 'nuevo_sin_etiqueta',
    categoriaId: 'electronica',
    subcategoriaId: 'electronica-consolas',
    precioActual: 3400,
    precioBase: 2500,
    incrementoMinimo: 50,
    totalPujas: 15,
    estado: 'activa',
    finalizaEnHoras: 0.12, // 7 min — urgente
    iniciaEnHorasAtras: 5,
    vendedor: VENDEDORES.carlos,
    fotoSeed: 30,
    descripcion: 'PS5 Slim Digital con 2 DualSense y 8 juegos digitales. FIFA 25, Spider-Man 2, God of War Ragnarök, GTA V, Horizon, The Last of Us Part I, Astro Bot, Ratchet & Clank.',
  }),
  crearSubasta({
    id: 'mock-sub-004',
    titulo: 'Samsung Galaxy S24 Ultra 512GB Titanium',
    condicion: 'nuevo_con_etiqueta',
    categoriaId: 'electronica',
    subcategoriaId: 'electronica-celulares',
    precioActual: 5200,
    precioBase: 4800,
    incrementoMinimo: 50,
    totalPujas: 6,
    estado: 'activa',
    finalizaEnHoras: 3,
    vendedor: VENDEDORES.carlos,
    fotoSeed: 40,
  }),
  crearSubasta({
    id: 'mock-sub-005',
    titulo: 'AirPods Pro 2 USB-C — sellados',
    condicion: 'nuevo_con_etiqueta',
    categoriaId: 'electronica',
    subcategoriaId: 'electronica-audio',
    precioActual: 980,
    precioBase: 800,
    incrementoMinimo: 20,
    totalPujas: 4,
    estado: 'activa',
    finalizaEnHoras: 8,
    vendedor: VENDEDORES.carlos,
    fotoSeed: 50,
  }),

  // ── Vehículos ──────────────────────────────────────
  crearSubasta({
    id: 'mock-sub-006',
    titulo: 'Scooter eléctrico Xiaomi Pro 2 — 45km autonomía',
    condicion: 'buen_estado',
    categoriaId: 'vehiculos',
    subcategoriaId: 'vehiculos-scooters-bicis-electricas',
    precioActual: 2200,
    precioBase: 1500,
    incrementoMinimo: 50,
    totalPujas: 7,
    estado: 'activa',
    finalizaEnHoras: 2,
    vendedor: VENDEDORES.miguel,
    fotoSeed: 60,
    descripcion: 'Xiaomi Mi Electric Scooter Pro 2, 45km de autonomía real. Neumáticos cambiados hace 2 meses. Incluye candado con cadena y soporte para celular.',
  }),
  crearSubasta({
    id: 'mock-sub-007',
    titulo: 'Casco AGV K3 talle M — casi sin uso',
    condicion: 'como_nuevo',
    categoriaId: 'vehiculos',
    subcategoriaId: 'vehiculos-accesorios',
    precioActual: 650,
    precioBase: 400,
    incrementoMinimo: 20,
    totalPujas: 3,
    estado: 'activa',
    finalizaEnHoras: 18,
    vendedor: VENDEDORES.miguel,
    fotoSeed: 70,
  }),

  // ── Deportes ───────────────────────────────────────
  crearSubasta({
    id: 'mock-sub-008',
    titulo: 'Bicicleta Trek Marlin 7 Aro 29 — Shimano Deore',
    condicion: 'buen_estado',
    categoriaId: 'deportes',
    subcategoriaId: 'deportes-bicicletas',
    precioActual: 5100,
    precioBase: 4200,
    incrementoMinimo: 100,
    totalPujas: 5,
    estado: 'activa',
    finalizaEnHoras: 5,
    vendedor: VENDEDORES.jorge,
    fotoSeed: 80,
    descripcion: 'Trek Marlin 7 rodado 29, cuadro talla M. Shimano Deore 1x10, frenos hidráulicos. Perfecta para trails en SCZ. Incluye portabotella y luces.',
  }),
  crearSubasta({
    id: 'mock-sub-009',
    titulo: 'Mancuernas ajustables 24kg c/u — par completo',
    condicion: 'buen_estado',
    categoriaId: 'deportes',
    subcategoriaId: 'deportes-gimnasio-fitness',
    precioActual: 850,
    precioBase: 600,
    incrementoMinimo: 20,
    totalPujas: 3,
    estado: 'activa',
    finalizaEnHoras: 24,
    vendedor: VENDEDORES.jorge,
    fotoSeed: 90,
  }),

  // ── Hogar ──────────────────────────────────────────
  crearSubasta({
    id: 'mock-sub-010',
    titulo: 'Sofá esquinero 3 cuerpos gris — tela premium',
    condicion: 'buen_estado',
    categoriaId: 'hogar',
    subcategoriaId: 'hogar-muebles',
    precioActual: 3200,
    precioBase: 2800,
    incrementoMinimo: 50,
    totalPujas: 2,
    estado: 'activa',
    finalizaEnHoras: 36,
    vendedor: VENDEDORES.andrea,
    fotoSeed: 11,
    descripcion: 'Sofá esquinero de 3 cuerpos en tela gris premium. Medidas: 2.80m x 1.60m. Solo 1 año de uso, sin manchas. Incluye 4 cojines decorativos.',
  }),
  crearSubasta({
    id: 'mock-sub-011',
    titulo: 'Aire acondicionado split 12000 BTU Midea',
    condicion: 'buen_estado',
    categoriaId: 'hogar',
    subcategoriaId: 'hogar-climatizacion',
    precioActual: 1800,
    precioBase: 1400,
    incrementoMinimo: 50,
    totalPujas: 4,
    estado: 'activa',
    finalizaEnHoras: 12,
    vendedor: VENDEDORES.andrea,
    fotoSeed: 21,
  }),

  // ── Ropa ───────────────────────────────────────────
  crearSubasta({
    id: 'mock-sub-012',
    titulo: 'Nike Air Jordan 1 Retro High OG — talle 42',
    condicion: 'nuevo_con_etiqueta',
    categoriaId: 'ropa',
    subcategoriaId: 'ropa-calzado',
    precioActual: 1100,
    precioBase: 800,
    incrementoMinimo: 20,
    totalPujas: 9,
    estado: 'activa',
    finalizaEnHoras: 1.5,
    vendedor: VENDEDORES.lucia,
    fotoSeed: 31,
    descripcion: 'Jordan 1 Retro High OG colorway "Chicago". Talle 42 EU / 9.5 US. Selladas, nunca usadas. Con caja y etiquetas originales.',
  }),

  // ── Finalizadas (para /mis-ordenes y /tiendas) ─────
  crearSubasta({
    id: 'mock-sub-013',
    titulo: 'Nintendo Switch OLED + 3 juegos',
    condicion: 'como_nuevo',
    categoriaId: 'electronica',
    subcategoriaId: 'electronica-consolas',
    precioActual: 2100,
    precioBase: 1600,
    totalPujas: 11,
    estado: 'finalizada',
    finalizaEnHoras: -2, // terminó hace 2h
    vendedor: VENDEDORES.carlos,
    fotoSeed: 41,
    ganadorId: 'mock-comprador-001',
  }),
  crearSubasta({
    id: 'mock-sub-014',
    titulo: 'Guitarra acústica Yamaha FG800',
    condicion: 'buen_estado',
    categoriaId: 'otros',
    subcategoriaId: 'otros-instrumentos-musicales',
    precioActual: 750,
    precioBase: 500,
    totalPujas: 6,
    estado: 'finalizada',
    finalizaEnHoras: -8, // terminó hace 8h
    vendedor: VENDEDORES.jorge,
    fotoSeed: 51,
    ganadorId: 'mock-comprador-001',
  }),
  crearSubasta({
    id: 'mock-sub-015',
    titulo: 'Reloj Casio G-Shock GA-2100 "CasiOak"',
    condicion: 'nuevo_sin_etiqueta',
    categoriaId: 'ropa',
    subcategoriaId: 'ropa-relojes-joyas-lentes',
    precioActual: 480,
    precioBase: 300,
    totalPujas: 7,
    estado: 'finalizada',
    finalizaEnHoras: -24,
    vendedor: VENDEDORES.lucia,
    fotoSeed: 61,
    ganadorId: 'mock-comprador-001',
  }),

  // ── Ventas en lives ────────────────────────────────
  crearSubasta({
    id: 'mock-sub-016',
    titulo: 'Cámara Canon EOS M50 con lente 15-45mm',
    condicion: 'como_nuevo',
    categoriaId: 'electronica',
    subcategoriaId: 'electronica-audio',
    precioActual: 2900,
    totalPujas: 5,
    estado: 'pausada',
    finalizaEnHoras: 2,
    vendedor: VENDEDORES.carlos,
    fotoSeed: 71,
  }),
  crearSubasta({
    id: 'mock-sub-017',
    titulo: 'Campera de cuero talle M',
    condicion: 'buen_estado',
    categoriaId: 'ropa',
    subcategoriaId: 'ropa-calzado',
    precioActual: 420,
    totalPujas: 4,
    estado: 'cancelada',
    finalizaEnHoras: 4,
    vendedor: VENDEDORES.lucia,
    fotoSeed: 81,
    vendidaEnLive: true,
  }),
];

// ─── Reputación compacta por vendedor (para badges en cards) ────────────────

const MOCK_REPUTACION_COMPACTA: Record<string, ReputacionCompacta> = {
  [VENDEDORES.carlos.id]:  { insignia: calcularInsignia(47), esVerificado: true,  promedioCalificacion: 4.8, totalCalificaciones: 15 },
  [VENDEDORES.lucia.id]:   { insignia: calcularInsignia(12), esVerificado: true,  promedioCalificacion: 4.5, totalCalificaciones: 9 },
  [VENDEDORES.jorge.id]:   { insignia: calcularInsignia(6),  esVerificado: true,  promedioCalificacion: 4.2, totalCalificaciones: 5 },
  [VENDEDORES.andrea.id]:  { insignia: calcularInsignia(2),  esVerificado: false, promedioCalificacion: null, totalCalificaciones: 0 },
  [VENDEDORES.miguel.id]:  { insignia: calcularInsignia(23), esVerificado: true,  promedioCalificacion: 4.7, totalCalificaciones: 12 },
};

// ─── Exports tipados ────────────────────────────────────────────────────────

/** Todas las subastas mock como SubastaFeedItem (con reputación compacta del vendedor) */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const MOCK_SUBASTAS: SubastaFeedItem[] = MOCK_SUBASTAS_RAW.map(({ _detalle, ...rest }) => ({
  ...rest,
  vendedor: {
    ...rest.vendedor,
    reputacion: MOCK_REPUTACION_COMPACTA[rest.vendedor.id] ?? undefined,
  },
}));

/** Lookup por ID para la vista de detalle */
export function getMockSubastaDetalle(id: string): SubastaDetalle | null {
  const raw = MOCK_SUBASTAS_RAW.find((s) => s.id === id);
  if (!raw) return null;

  const { _detalle, ...feedItem } = raw;
  return {
    ...feedItem,
    producto: {
      ...feedItem.producto,
      descripcion: _detalle.descripcion,
      precioBase: _detalle.precioBase,
    },
    ganadorId: _detalle.ganadorId,
    precioReserva: _detalle.precioReserva,
    vendidaEnLive: _detalle.vendidaEnLive,
  };
}

/** Pujas mock para el detalle */
export function getMockPujas(subastaId: string): PujaItem[] {
  const subasta = MOCK_SUBASTAS.find((s) => s.id === subastaId);
  if (!subasta || subasta.totalPujas === 0) return [];

  const nombres = ['María López', 'Juan Rojas', 'Ana Gutiérrez', 'Pedro Vargas', 'Sofía Chávez'];
  const pujas: PujaItem[] = [];

  for (let i = 0; i < Math.min(subasta.totalPujas, 8); i++) {
    const monto = subasta.precioActual - (i * subasta.incrementoMinimo);
    if (monto < 1) break;

    pujas.push({
      id: `mock-puja-${subastaId}-${i}`,
      compradorId: `mock-comprador-${(i % nombres.length) + 1}`.padStart(3, '0'),
      compradorNombre: nombres[i % nombres.length],
      monto,
      creadaEn: horasAtras(i * 0.5),
    });
  }

  return pujas;
}

/** Tienda mock por slug */
export function getMockTienda(slug: string): TiendaPublica | null {
  const vendedor = Object.values(VENDEDORES).find((v) => v.tiendaSlug === slug);
  if (!vendedor) return null;

  return {
    slug,
    // Mock sellers do not share their phone.
    vendedor: { id: vendedor.id, nombreCompleto: vendedor.nombreCompleto, telefono: null, ciudad: null, zona: null },
    creadaEn: '2025-09-15T00:00:00Z',
  };
}

/** Usuario mock para probar /perfil, /mis-subastas, etc. */
export const MOCK_CURRENT_USER: CurrentUserLookup = {
  status: 'authenticated',
  message: null,
  user: {
    id: VENDEDORES.carlos.id,
    phone: '70001111',
    profile: {
      id: VENDEDORES.carlos.id,
      phone: '70001111',
      fullName: VENDEDORES.carlos.nombreCompleto,
      nombre: 'Carlos',
      apellido: 'Mendoza',
      email: 'carlos@example.com',
      ciudad: 'Santa Cruz de la Sierra',
      zona: 'Equipetrol',
      mostrarTelefono: false,
      storeSlug: VENDEDORES.carlos.tiendaSlug,
    },
  },
};

/** Comprador mock para /mis-ordenes */
export const MOCK_COMPRADOR_ID = 'mock-comprador-001';

/** Stats del vendedor mock para /vender */
export function getMockVendedorStats(vendedorId: string): VendedorStats {
  const subastas = MOCK_SUBASTAS.filter((s) => s.vendedor.id === vendedorId);
  const activas = subastas.filter((s) => s.estado === 'activa' || s.estado === 'pausada');
  const finalizadas = subastas.filter((s) => s.estado === 'finalizada');

  return {
    subastasActivas: activas.length,
    subastasFinalizadas: finalizadas.length,
    totalPujas: subastas.reduce((acc, s) => acc + s.totalPujas, 0),
    ingresosTotales: finalizadas.reduce((acc, s) => acc + s.precioActual, 0),
    subastasCanceladas: 0,
  };
}

// ─── Reputación mock ────────────────────────────────────────────────────────

const MOCK_COMPRADORES = ['María López', 'Juan Rojas', 'Ana Gutiérrez', 'Pedro Vargas', 'Sofía Chávez'];

function crearCalificacionesMock(vendedorId: string, count: number): CalificacionItem[] {
  const calificaciones: CalificacionItem[] = [];
  const comentarios = [
    'Excelente vendedor, producto tal cual la descripción. Entrega rápida.',
    'Todo perfecto, buena comunicación y el producto llegó bien.',
    'Muy buen producto, lo recomiendo. El vendedor respondió rápido.',
    'Buen estado, cumplió con lo prometido.',
    'El producto estaba mejor de lo esperado, muy contento.',
    null, // sin comentario
    'Coordinación rápida, sin problemas.',
    'Un poco tardó la entrega pero el producto está impecable.',
    null,
    'Vendedor confiable, ya es la segunda vez que le compro.',
  ];

  for (let i = 0; i < count; i++) {
    const puntaje = i < count * 0.6 ? 5 : i < count * 0.85 ? 4 : 3;
    calificaciones.push({
      id: `mock-cal-${vendedorId}-${i}`,
      ordenId: `mock-orden-${vendedorId}-${i}`,
      autorId: `mock-comprador-${(i % 5) + 1}`.padStart(3, '0'),
      autorNombre: MOCK_COMPRADORES[i % MOCK_COMPRADORES.length],
      destinatarioId: vendedorId,
      puntaje,
      comentario: comentarios[i % comentarios.length],
      productoTitulo: MOCK_SUBASTAS_RAW[i % MOCK_SUBASTAS_RAW.length].producto.titulo,
      creadaEn: horasAtras((i + 1) * 24),
    });
  }

  return calificaciones;
}

const MOCK_REPUTACIONES: Record<string, { ventas: number; compras: number }> = {
  [VENDEDORES.carlos.id]:  { ventas: 47, compras: 3 },
  [VENDEDORES.lucia.id]:   { ventas: 12, compras: 8 },
  [VENDEDORES.jorge.id]:   { ventas: 6, compras: 15 },
  [VENDEDORES.andrea.id]:  { ventas: 2, compras: 5 },
  [VENDEDORES.miguel.id]:  { ventas: 23, compras: 1 },
};

export function getMockReputacion(vendedorId: string): ReputacionResumen {
  const stats = MOCK_REPUTACIONES[vendedorId] ?? { ventas: 0, compras: 0 };
  const totalCalificaciones = Math.min(stats.ventas, 15); // máximo 15 reviews mock
  const calificaciones = crearCalificacionesMock(vendedorId, totalCalificaciones);

  const promedio = calificaciones.length > 0
    ? calificaciones.reduce((acc, c) => acc + c.puntaje, 0) / calificaciones.length
    : null;

  const insignia = calcularInsignia(stats.ventas);
  const esVerificado = stats.ventas >= 5 && (promedio === null || promedio >= 4.0);

  return {
    usuarioId: vendedorId,
    promedioCalificacion: promedio ? Math.round(promedio * 10) / 10 : null,
    totalCalificaciones,
    totalVentas: stats.ventas,
    totalCompras: stats.compras,
    insignia,
    esVerificado,
    calificacionesRecientes: calificaciones.slice(0, 8),
  };
}

/** Orden mock para /mis-ordenes/[id] */
export function getMockOrdenDetalle(subastaId: string, compradorId: string): OrdenDetalle | null {
  const raw = MOCK_SUBASTAS_RAW.find((s) => s.id === subastaId);
  if (!raw) return null;

  // En mock mode, las finalizadas tienen ganadorId = MOCK_COMPRADOR_ID
  if (raw._detalle.ganadorId !== compradorId && compradorId !== MOCK_COMPRADOR_ID) return null;

  return {
    subastaId: raw.id,
    estado: 'pendiente_coordinacion',
    precioFinal: raw.precioActual,
    comision: calcularComision(raw.precioActual),
    moneda: raw.moneda,
    finalizadaEn: raw.finalizaEn,
    producto: {
      id: raw.producto.id,
      titulo: raw.producto.titulo,
      descripcion: raw._detalle.descripcion,
      condicion: raw.producto.condicion,
      fotos: raw.producto.fotos,
    },
    vendedor: {
      id: raw.vendedor.id,
      nombreCompleto: raw.vendedor.nombreCompleto,
      tiendaSlug: raw.vendedor.tiendaSlug,
    },
    comprador: {
      id: compradorId,
      nombreCompleto: 'María López',
    },
  };
}

// ─── Ventas en lives ────────────────────────────────────────────────────────

function crearOrdenLive(
  id: string,
  titulo: string,
  monto: number,
  vendedor: OrdenLive['vendedor'],
  comprador: OrdenLive['comprador'],
): OrdenLive {
  return {
    id,
    estado: 'pendiente_coordinacion',
    monto,
    comision: calcularComision(monto),
    moneda: 'BOB',
    creadaEn: horasAtras(3),
    producto: { titulo, descripcion: 'Vendido en un live.', condicion: 'buen_estado', foto: foto(91) },
    vendedor,
    comprador,
  };
}

/** Una compra y una venta del usuario mock, para ver ambos lados. */
export const MOCK_ORDENES_LIVE: OrdenLive[] = [
  crearOrdenLive('mock-orden-live-001', 'Bolso de cuero artesanal', 350, VENDEDORES.lucia,
    { id: VENDEDORES.carlos.id, nombreCompleto: VENDEDORES.carlos.nombreCompleto }),
  crearOrdenLive('mock-orden-live-002', 'Parlante JBL Charge 5', 650, VENDEDORES.carlos,
    { id: MOCK_COMPRADOR_ID, nombreCompleto: 'María López' }),
];

export const MOCK_AVISOS: (AvisoPostor & { usuarioId: string })[] = [
  {
    id: 'mock-aviso-001',
    usuarioId: VENDEDORES.carlos.id,
    subastaId: 'mock-sub-017',
    mensaje: 'La subasta de "Campera de cuero talle M" se canceló porque el producto se vendió en un live.',
  },
];
