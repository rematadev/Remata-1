import type { ReservaVendedor } from './types';

export const URGENTE_MS = 3 * 60_000;

export function ordenar(reservas: ReservaVendedor[]): ReservaVendedor[] {
  return [...reservas].sort(
    (a, b) =>
      Number(Boolean(b.pagoReportadoEn)) - Number(Boolean(a.pagoReportadoEn)) || Date.parse(a.venceEn) - Date.parse(b.venceEn),
  );
}

export function urgentes(reservas: ReservaVendedor[], ahora: number): ReservaVendedor[] {
  return reservas.filter((r) => {
    const resta = Date.parse(r.venceEn) - ahora;
    return r.pagoReportadoEn !== null && resta > 0 && resta <= URGENTE_MS;
  });
}

export function mensajeDeConfirmacion(codigo: string | null, error: string, comprador: string): string {
  if (codigo !== 'RESERVA_VENCIDA') return error;
  return `La reserva venció antes de confirmar y el producto volvió a estar en venta. No quedó registrada ninguna venta. Si la plata ya te llegó, tenés que devolvérsela a ${comprador.replace(/\.+$/, '')}.`;
}
