import type { EstadoOrden } from '@/lib/supabase/types';
import { diaLaPaz, horaLaPaz } from './horario-texto';

export const porPagar = (estado: EstadoOrden) =>
	estado === 'pendiente_coordinacion' || estado === 'coordinando' || estado === 'pago_pendiente';

/** Un QR vigente se puede seguir pagando aunque el plazo haya pasado. */
export function plazoVencido(vencePagoEn: string | null | undefined, ahora: number, qrVence?: string | null) {
	if (!vencePagoEn || ahora < Date.parse(vencePagoEn)) return false;
	return !(qrVence && ahora < Date.parse(qrVence));
}

export const plazoTexto = (iso: string) => `${diaLaPaz(iso)} a las ${horaLaPaz(iso)}`;
export const avisoPagar = (iso: string) => `Pagá antes del ${plazoTexto(iso)}. Si no, la compra se cancela.`;
