import type { Database } from '@/lib/supabase/types';
import type { OrdenDetalle, OrdenResumen } from './types';

type Tables = Database['public']['Tables'];
type OrdenRow = Tables['ordenes']['Row'];
type SubastaRow = Tables['subastas']['Row'];
type ProductoRow = Tables['productos']['Row'];
type PerfilPublico = Pick<Database['public']['Views']['perfiles_publicos']['Row'], 'id' | 'nombre_completo'>;
type TiendaRow = Tables['tiendas']['Row'];

/**
 * Comisión Remata: 7% del precio final redondeado a centavos, mínimo Bs 5.
 * Espejo de public.calcular_comision(); solo para mock mode — con base real
 * la comisión guardada en ordenes.comision es la fuente de verdad.
 */
export function calcularComision(monto: number): number {
  return Math.max(Math.round(monto * 7) / 100, 5);
}

export function mapearOrdenResumen(orden: OrdenRow): OrdenResumen {
  return {
    id: orden.id,
    subastaId: orden.subasta_id,
    estado: orden.estado,
    monto: orden.monto,
    comision: orden.comision,
    moneda: orden.moneda,
  };
}

/** Orden derivada de una subasta finalizada cuando no hay base de datos. */
export function crearOrdenResumenMock(subasta: { id: string; precioActual: number; moneda: string }): OrdenResumen {
  return {
    id: null,
    subastaId: subasta.id,
    estado: 'pendiente_coordinacion',
    monto: subasta.precioActual,
    comision: calcularComision(subasta.precioActual),
    moneda: subasta.moneda,
  };
}

export function mapearOrdenDetalle(filas: {
  orden: OrdenRow;
  subasta: SubastaRow;
  producto: ProductoRow;
  vendedor: PerfilPublico;
  comprador: PerfilPublico;
  tienda: TiendaRow | null;
}): OrdenDetalle {
  const { orden, subasta, producto, vendedor, comprador, tienda } = filas;
  const fotos = Array.isArray(producto.fotos)
    ? producto.fotos.filter((foto): foto is string => typeof foto === 'string')
    : [];

  return {
    subastaId: orden.subasta_id,
    estado: orden.estado,
    precioFinal: orden.monto,
    comision: orden.comision,
    moneda: orden.moneda,
    finalizadaEn: subasta.finalizada_real_en ?? subasta.finaliza_en,
    producto: {
      id: producto.id,
      titulo: producto.titulo,
      descripcion: producto.descripcion,
      condicion: producto.condicion,
      fotos,
    },
    vendedor: {
      id: vendedor.id,
      nombreCompleto: vendedor.nombre_completo,
      tiendaSlug: tienda?.slug ?? null,
    },
    comprador: {
      id: comprador.id,
      nombreCompleto: comprador.nombre_completo,
    },
  };
}
