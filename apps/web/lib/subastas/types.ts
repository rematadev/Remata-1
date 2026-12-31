import type { PuntoEntrega } from '@/lib/envios/config';
import type { CiudadBolivia, CondicionProducto, EstadoOrden, EstadoSubasta } from '@/lib/supabase/types';

export type { EstadoOrden };

/** Info mínima de reputación para badges en cards y feed */
export type ReputacionCompacta = {
  insignia: InsigniaVendedor;
  esVerificado: boolean;
  promedioCalificacion: number | null;
  totalCalificaciones: number;
};

/** Subasta con datos del producto y la tienda para el feed */
export type SubastaFeedItem = {
  id: string;
  estado: EstadoSubasta;
  precioActual: number;
  incrementoMinimo: number;
  moneda: string;
  totalPujas: number;
  iniciaEn: string;
  finalizaEn: string;
  producto: {
    id: string;
    titulo: string;
    condicion: CondicionProducto;
    fotos: string[];
    categoriaId: string;
    /** Siempre pertenece a `categoriaId` (FK compuesta en productos). */
    subcategoriaId: string;
  };
  vendedor: {
    id: string;
    nombreCompleto: string;
    /** null when the seller has no store (a store is optional). */
    tiendaSlug: string | null;
    reputacion?: ReputacionCompacta;
    /** Remata comprobó su identidad. Ausente si no, o si no se pudo leer. */
    verificado?: boolean;
  };
};

/** Subasta completa para la pantalla de detalle */
export type SubastaDetalle = SubastaFeedItem & {
  /** Puntos de quien vende; falta si no se pudieron leer. */
  entregas?: PuntoEntrega[];
  producto: SubastaFeedItem['producto'] & {
    descripcion: string;
    precioBase: number;
  };
  ganadorId: string | null;
  precioReserva: number | null;
  /** Cancelada porque el producto se vendió en un live. */
  vendidaEnLive?: boolean;
};

/** Orden de una venta en un live: nace pagada y se abre por su id. */
export type OrdenLive = {
  id: string;
  estado: EstadoOrden;
  monto: number;
  comision: number;
  moneda: string;
  creadaEn: string;
  producto: { titulo: string; descripcion: string; condicion: CondicionProducto | null; foto: string | null };
  vendedor: { id: string; nombreCompleto: string; tiendaSlug: string | null };
  comprador: { id: string; nombreCompleto: string };
};

export type AvisoPostor = { id: string; subastaId: string; mensaje: string };

/** Puja individual para el historial */
export type PujaItem = {
  id: string;
  compradorId: string;
  compradorNombre: string;
  monto: number;
  creadaEn: string;
};

/** Resultado de procesar_puja() */
export type ProcesarPujaResult = {
  ok: boolean;
  error?: string;
  puja_id?: string;
  precio_actual?: number;
  finaliza_en?: string;
  timer_extendido?: boolean;
};

/** Categoría para filtros */
export type Categoria = {
  id: string;
  nombre: string;
  icono: string;
  orden: number;
};

/** Tienda pública con datos del vendedor */
export type TiendaPublica = {
  slug: string;
  vendedor: {
    id: string;
    nombreCompleto: string;
    /** Only when the seller chose to show it (perfiles_publicos); null otherwise. */
    telefono: string | null;
    ciudad: CiudadBolivia | null;
    zona: string | null;
  };
  creadaEn: string;
};

/** Estadísticas del vendedor para el dashboard /vender */
export type VendedorStats = {
  subastasActivas: number;
  subastasFinalizadas: number;
  totalPujas: number;
  ingresosTotales: number;
  subastasCanceladas: number;
};

/**
 * Datos guardados de la orden de una subasta (tabla ordenes).
 * `id` es null en mock mode, donde la orden se deriva de la subasta.
 */
export type OrdenResumen = {
  id: string | null;
  subastaId: string;
  estado: EstadoOrden;
  monto: number;
  comision: number;
  moneda: string;
};

/** Orden con producto y partes para /mis-ordenes/[id] (se busca por subasta_id) */
export type OrdenDetalle = {
  subastaId: string;
  estado: EstadoOrden;
  precioFinal: number;
  comision: number;
  moneda: string;
  finalizadaEn: string;
  producto: {
    id: string;
    titulo: string;
    descripcion: string;
    condicion: CondicionProducto;
    fotos: string[];
  };
  vendedor: {
    id: string;
    nombreCompleto: string;
    /** null when the seller has no store. */
    tiendaSlug: string | null;
  };
  comprador: {
    id: string;
    nombreCompleto: string;
  };
};

// ─── Reputación ─────────────────────────────────────────────────────────────

/** Calificación individual de una transacción */
export type CalificacionItem = {
  id: string;
  ordenId: string;
  autorId: string;
  autorNombre: string;
  destinatarioId: string;
  puntaje: number; // 1-5
  comentario: string | null;
  productoTitulo: string;
  creadaEn: string;
};

/** Insignia por cantidad de ventas */
export type InsigniaVendedor =
  | 'nuevo'        // 0 ventas
  | 'activo'       // 5+
  | 'destacado'    // 20+
  | 'premium'      // 50+
  | 'elite';       // 100+

export const INSIGNIA_CONFIG: Record<InsigniaVendedor, { label: string; icono: string; minVentas: number }> = {
  nuevo:     { label: 'Nuevo vendedor',     icono: '🌱', minVentas: 0 },
  activo:    { label: 'Vendedor activo',    icono: '⭐', minVentas: 5 },
  destacado: { label: 'Vendedor destacado', icono: '🔥', minVentas: 20 },
  premium:   { label: 'Vendedor premium',   icono: '💎', minVentas: 50 },
  elite:     { label: 'Vendedor élite',     icono: '👑', minVentas: 100 },
};

export function calcularInsignia(totalVentas: number): InsigniaVendedor {
  if (totalVentas >= 100) return 'elite';
  if (totalVentas >= 50) return 'premium';
  if (totalVentas >= 20) return 'destacado';
  if (totalVentas >= 5) return 'activo';
  return 'nuevo';
}

/** Resumen de reputación de un vendedor o comprador */
export type ReputacionResumen = {
  usuarioId: string;
  promedioCalificacion: number | null; // null = sin calificaciones
  totalCalificaciones: number;
  totalVentas: number;
  totalCompras: number;
  insignia: InsigniaVendedor;
  esVerificado: boolean; // automática: 5+ ventas, 0 disputas, rating >= 4.0
  calificacionesRecientes: CalificacionItem[];
};

/** Labels legibles de condición */
export const CONDICION_LABELS: Record<CondicionProducto, string> = {
  nuevo_con_etiqueta: 'Nuevo con etiqueta',
  nuevo_sin_etiqueta: 'Nuevo sin etiqueta',
  como_nuevo: 'Como nuevo',
  buen_estado: 'Buen estado',
  aceptable: 'Aceptable',
  para_reparar: 'Para reparar'
};
