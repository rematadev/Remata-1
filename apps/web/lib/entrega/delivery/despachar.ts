import type { EstadoOrden } from '@/lib/subastas/types';
import type { CoordinacionEntrega } from '../types';
import type { DeliveryProvider, ResultadoEnvio, SolicitudEnvio } from './types';

/** Datos de la orden necesarios para pedir el envío. */
export type OrdenDespacho = {
  id: string;
  vendedorId: string;
  estado: EstadoOrden;
  direccionRetiro?: string;
  telefonoComprador?: string;
  telefonoVendedor?: string;
};

export type ResultadoGuardDespacho = { ok: true } | { ok: false; motivo: string };

/**
 * Regla 3 + flujo "pago → Yango recoge": solo delivery, ambas partes
 * confirmaron el horario y el pago ya está confirmado.
 */
export function puedeDespachar({
  estadoOrden,
  coordinacion,
}: {
  estadoOrden: EstadoOrden;
  coordinacion: CoordinacionEntrega | null;
}): ResultadoGuardDespacho {
  if (!coordinacion) {
    return { ok: false, motivo: 'La orden todavía no tiene una entrega coordinada.' };
  }
  if (coordinacion.modalidad !== 'delivery') {
    return { ok: false, motivo: 'La entrega es por pickup; no se solicita envío.' };
  }
  if (!coordinacion.confirmadoCompradorEn) {
    return { ok: false, motivo: 'Falta que el comprador confirme el horario de entrega.' };
  }
  if (!coordinacion.confirmadoVendedorEn) {
    return { ok: false, motivo: 'Falta que el vendedor confirme el horario de entrega.' };
  }
  if (!coordinacion.direccion?.trim()) {
    return { ok: false, motivo: 'La entrega no tiene dirección de destino.' };
  }
  if (estadoOrden !== 'pago_confirmado') {
    return { ok: false, motivo: 'El envío solo se puede solicitar con el pago confirmado.' };
  }
  return { ok: true };
}

export async function despacharEnvio({
  orden,
  coordinacion,
  provider,
}: {
  orden: OrdenDespacho;
  coordinacion: CoordinacionEntrega | null;
  provider: DeliveryProvider;
}): Promise<ResultadoEnvio> {
  const guard = puedeDespachar({ estadoOrden: orden.estado, coordinacion });
  if (!guard.ok) return { ok: false, error: guard.motivo };
  // El guard garantiza coordinación delivery con dirección.
  if (!coordinacion?.direccion) {
    return { ok: false, error: 'La entrega no tiene dirección de destino.' };
  }

  const solicitud: SolicitudEnvio = {
    ordenId: orden.id,
    origen: {
      vendedorId: orden.vendedorId,
      ...(orden.direccionRetiro ? { direccion: orden.direccionRetiro } : {}),
    },
    destino: { direccion: coordinacion.direccion.trim() },
    horario: coordinacion.horario,
    ...(orden.telefonoComprador ? { telefonoComprador: orden.telefonoComprador } : {}),
    ...(orden.telefonoVendedor ? { telefonoVendedor: orden.telefonoVendedor } : {}),
  };
  return provider.solicitarEnvio(solicitud);
}
