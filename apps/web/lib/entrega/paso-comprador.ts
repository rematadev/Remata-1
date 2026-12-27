import type { Compra } from '@/lib/recepcion/leer';
import type { EstadoOrden } from '@/lib/supabase/types';
import type { CoordinacionLeida } from './paso-vendedor';
import { plazoVencido } from './plazo';

export type DatosCompra = {
	orden: { estado: EstadoOrden; live: boolean; vencePagoEn?: string | null; sinPago?: boolean };
	/** Vencimiento del último QR sin pagar. */
	qrVence?: string | null;
	pagosActivos: boolean;
	/** Bolivianos. */
	monto: number;
	/** null si no hubo pago con QR: no hay plata guardada ni nada que responder. */
	compra: Compra | null;
	coordinacion: CoordinacionLeida | null;
};

type Detalle =
	| { tipo: 'falta_pagar' | 'plazo_vencido' | 'elegir' | 'elegido' | 'no_llego' | 'reclamo' | 'recibido' | 'resuelto' | 'devuelto' | 'cancelada' | 'cerrada' }
	| { tipo: 'te_llego'; vencido: boolean };

export type PasoComprador = Detalle & {
	guardada: boolean;
	/** La base acepta "Sí, me llegó". */
	puedeConfirmar: boolean;
	/** La base acepta "Todavía no". */
	puedeNoLlego: boolean;
};

const DIA = 24 * 3_600_000;

export function pasoComprador(d: DatosCompra, ahora: number): PasoComprador {
	const { orden, compra, coordinacion: c } = d;
	const abierta = compra?.fase === 'camino' || compra?.fase === 'entregado' || compra?.fase === 'revision';
	const reclamo = compra?.fase === 'revision' ? compra.reclamo : null;
	const pagado = compra?.pago.pagado_en ? Date.parse(compra.pago.pagado_en) : NaN;
	const punto = c?.forma === 'punto';
	const empezo = c?.forma === 'coordinar' || (punto && ahora >= Date.parse(c.horario!));
	const termino = punto ? ahora >= Date.parse(c.horario_fin!) : ahora >= pagado + 3 * DIA;

	const comun = {
		guardada: abierta || compra?.fase === 'cancelada',
		puedeConfirmar: abierta && (Boolean(compra.entrega) || reclamo?.motivo === 'no_llego' || empezo),
		puedeNoLlego: abierta && !reclamo && (Boolean(compra.entrega) || termino || ahora >= pagado + 7 * DIA),
	};
	const es = (detalle: Detalle): PasoComprador => ({ ...comun, ...detalle });

	if (compra?.fase === 'devolucion') return es({ tipo: 'devuelto' });
	if (compra?.fase === 'terminado') return es({ tipo: compra.resolucion ? 'resuelto' : 'recibido' });
	if (compra?.fase === 'cancelada' || orden.estado === 'cancelada') return es({ tipo: 'cancelada' });
	if (reclamo) return es({ tipo: reclamo.motivo === 'no_llego' ? 'no_llego' : 'reclamo' });
	if (compra?.entrega) return es({ tipo: 'te_llego', vencido: ahora >= Date.parse(compra.entrega.libera_en) });
	if (orden.estado === 'completada' || orden.estado === 'entregado') return es({ tipo: 'cerrada' });
	if (!compra && !orden.live && d.pagosActivos) return es({ tipo: plazoVencido(orden.vencePagoEn, ahora, d.qrVence) ? 'plazo_vencido' : 'falta_pagar' });
	return es({ tipo: c?.forma ? 'elegido' : 'elegir' });
}
