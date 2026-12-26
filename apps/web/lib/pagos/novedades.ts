import type { Pago } from './types';

const CLAVE = 'remata.pagos.avisados';

/** Lo que hay que contarle a quien compró aunque la hoja estuviera cerrada. */
export const esNovedad = (p: Pago) =>
  // Una compra devuelta por un reclamo se sigue en su orden: no interrumpe el live.
  ((p.estado === 'a_devolver' || p.estado === 'devuelto') && !p.compraDevuelta) ||
  (p.estado === 'pagado' && p.pagadoEn !== null && Date.parse(p.pagadoEn) > Date.parse(p.venceEn));

const clave = (p: Pago) => `${p.id}:${p.estado}`;

function leidos(): string[] {
  try {
    return JSON.parse(window.localStorage.getItem(CLAVE) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export const yaAvisado = (p: Pago) => leidos().includes(clave(p));

export function marcarAvisado(p: Pago) {
  if (yaAvisado(p)) return;
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify([...leidos(), clave(p)].slice(-50)));
  } catch (error) {
    console.error('pagos: no se pudo guardar el aviso', error);
  }
}
