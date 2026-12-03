import type { CondicionProducto, EstadoSubasta } from '@/lib/supabase/types';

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
  };
  vendedor: {
    id: string;
    nombreCompleto: string;
    tiendaSlug: string;
    reputacion?: ReputacionCompacta;
  };
};

/** Subasta completa para la pantalla de detalle */
export type SubastaDetalle = SubastaFeedItem & {
  producto: SubastaFeedItem['producto'] & {
    descripcion: string;
    precioBase: number;
  };
  ganadorId: string | null;
  precioReserva: number | null;
};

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

/** Estado del flujo post-subasta para /mis-ordenes/[id] */
export type EstadoOrden =
  | 'pendiente_coordinacion'
  | 'coordinando'
  | 'pago_pendiente'
  | 'pago_confirmado'
  | 'en_camino'
  | 'entregado'
  | 'completada'
  | 'cancelada';

/** Orden (derivada de subasta finalizada hasta que exista tabla ordenes) */
export type OrdenDetalle = {
  subastaId: string;
  estado: EstadoOrden;
  precioFinal: number;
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
    tiendaSlug: string;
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
