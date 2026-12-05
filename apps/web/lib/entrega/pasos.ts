import type { EstadoOrden } from '@/lib/supabase/types';
import type { CoordinacionEntrega } from './types';

export type EstadoPaso = 'completado' | 'activo' | 'futuro';

export type EstadosPasos = {
  propuesta: EstadoPaso;
  modalidad: EstadoPaso;
  confirmacion: EstadoPaso;
  pago: EstadoPaso;
  entrega: EstadoPaso;
  calificacion: EstadoPaso;
};

const EN_COORDINACION: readonly EstadoOrden[] = ['pendiente_coordinacion', 'coordinando'];
const COORDINACION_CERRADA: readonly EstadoOrden[] = ['pago_pendiente', 'pago_confirmado', 'en_camino', 'entregado', 'completada'];
const PAGO_HECHO: readonly EstadoOrden[] = ['pago_confirmado', 'en_camino', 'entregado', 'completada'];
const ENTREGA_HECHA: readonly EstadoOrden[] = ['entregado', 'completada'];

/** Estado visual de cada paso de /ordenes/[id] a partir de la orden y la coordinación. */
export function derivarEstadosPasos(
  estado: EstadoOrden,
  coordinacion: CoordinacionEntrega | null,
  yaCalificado: boolean,
): EstadosPasos {
  const cerrada = COORDINACION_CERRADA.includes(estado);
  const enCoordinacion = EN_COORDINACION.includes(estado);
  const propuesta = coordinacion !== null || cerrada;

  return {
    propuesta: propuesta ? 'completado' : enCoordinacion ? 'activo' : 'futuro',
    modalidad: propuesta ? 'completado' : 'futuro',
    confirmacion: cerrada ? 'completado' : enCoordinacion && coordinacion ? 'activo' : 'futuro',
    pago: PAGO_HECHO.includes(estado) ? 'completado' : estado === 'pago_pendiente' ? 'activo' : 'futuro',
    entrega: ENTREGA_HECHA.includes(estado) ? 'completado' : estado === 'en_camino' ? 'activo' : 'futuro',
    calificacion: yaCalificado ? 'completado' : 'futuro',
  };
}

export type AccionCoordinacion =
  | 'proponer'
  | 'esperar_propuesta'
  | 'confirmar'
  | 'esperar_confirmacion'
  | 'confirmada'
  | 'cerrada';

/** Qué puede hacer el usuario actual en la coordinación. La RPC vuelve a validarlo. */
export function derivarAccionCoordinacion(parametros: {
  estado: EstadoOrden;
  coordinacion: CoordinacionEntrega | null;
  usuarioId: string;
  esComprador: boolean;
}): AccionCoordinacion {
  const { estado, coordinacion, usuarioId, esComprador } = parametros;

  if (coordinacion?.confirmadoCompradorEn && coordinacion.confirmadoVendedorEn) return 'confirmada';
  if (!EN_COORDINACION.includes(estado)) return 'cerrada';
  if (!coordinacion) return esComprador ? 'proponer' : 'esperar_propuesta';
  return coordinacion.propuestoPor === usuarioId ? 'esperar_confirmacion' : 'confirmar';
}
