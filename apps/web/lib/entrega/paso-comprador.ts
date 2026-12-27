import type { Compra } from '@/lib/recepcion/leer';
import type { EstadoOrden } from '@/lib/supabase/types';
import type { CoordinacionLeida, EnvioLeido, Parte } from './paso-vendedor';

export type DatosCompra = {
	orden: { estado: EstadoOrden; live: boolean };
	pagosActivos: boolean;
	/** Bolivianos. */
	monto: number;
	/** null si no hubo pago con QR: no hay plata guardada ni nada que responder. */
	compra: Compra | null;
	coordinacion: CoordinacionLeida | null;
	/** El de número más alto. */
	envio: EnvioLeido | null;
	/** La base la entrega solo si se retira en persona y ya se pagó. */
	direccionRetiro: string | null;
};

type Detalle =
	| { tipo: 'elegir' | 'falta_pagar' | 'agendada' | 'esperando_costo' | 'aprobar_costo' | 'esperar_salida' | 'en_camino'
		| 'retirar' | 'plazo_pasado' | 'no_llego' | 'reclamo' | 'recibido' | 'resuelto' | 'devuelto' | 'cancelada' | 'cerrada' }
	| { tipo: 'te_llego'; vencido: boolean }
	| { tipo: 'no_salio'; viaje: 'no_salio' | 'fallido'; falto: Parte | null };

export type PasoComprador = Detalle & {
	guardada: boolean;
	puedeCambiar: boolean;
	/** La base acepta "Sí, me llegó". */
	puedeConfirmar: boolean;
	/** La base acepta "Todavía no". */
	puedeNoLlego: boolean;
};

const HORA = 3_600_000;
const DIA = 24 * HORA;

export function pasoComprador(d: DatosCompra, ahora: number): PasoComprador {
	const { orden, compra, coordinacion: c, envio } = d;
	const acordada = Boolean(c?.confirmado_comprador_en && c.confirmado_vendedor_en);
	const hora = c ? Date.parse(c.horario) : NaN;
	const abierta = compra?.fase === 'camino' || compra?.fase === 'entregado' || compra?.fase === 'revision';
	const reclamo = compra?.fase === 'revision' ? compra.reclamo : null;
	const pagado = compra?.pago.pagado_en ? Date.parse(compra.pago.pagado_en) : NaN;

	const comun = {
		guardada: abierta || compra?.fase === 'cancelada',
		puedeCambiar: false,
		puedeConfirmar: abierta && (Boolean(compra.entrega) || reclamo?.motivo === 'no_llego' || envio?.estado === 'pedido'
			|| (acordada && c?.modalidad === 'pickup' && ahora >= hora)),
		puedeNoLlego: abierta && !reclamo && (Boolean(compra.entrega)
			|| ahora >= (acordada ? hora : pagado + 3 * DIA) || ahora >= pagado + 7 * DIA),
	};
	const es = (detalle: Detalle, puedeCambiar = false): PasoComprador => ({ ...comun, ...detalle, puedeCambiar });

	if (compra?.fase === 'devolucion') return es({ tipo: 'devuelto' });
	if (compra?.fase === 'terminado') return es({ tipo: compra.resolucion ? 'resuelto' : 'recibido' });
	if (compra?.fase === 'cancelada' || orden.estado === 'cancelada') return es({ tipo: 'cancelada' });
	if (reclamo) return es({ tipo: reclamo.motivo === 'no_llego' ? 'no_llego' : 'reclamo' });
	if (compra?.entrega) return es({ tipo: 'te_llego', vencido: ahora >= Date.parse(compra.entrega.libera_en) });
	if (orden.estado === 'completada' || orden.estado === 'entregado') return es({ tipo: 'cerrada' });

	if (!c || !acordada) {
		if (c && envio && (envio.estado === 'no_salio' || envio.estado === 'fallido') && Date.parse(envio.horario) === hora) {
			return es({ tipo: 'no_salio', viaje: envio.estado, falto: envio.falto });
		}
		return es({ tipo: 'elegir' });
	}

	const actual = envio && Date.parse(envio.horario) === hora ? envio : null;
	const puedeCambiar = ahora < hora && orden.estado !== 'en_camino' && actual?.estado !== 'pedido';
	if (d.pagosActivos && !orden.live && !compra && orden.estado === 'pago_pendiente') return es({ tipo: 'falta_pagar' }, puedeCambiar);
	if (c.modalidad === 'pickup') return ahora >= hora ? es({ tipo: 'retirar' }) : es({ tipo: 'agendada' }, puedeCambiar);
	// Sin paga_envio es una coordinación anterior: no tiene envío que seguir.
	if (!c.paga_envio) return es({ tipo: 'agendada' }, puedeCambiar);

	switch (actual?.estado) {
		case 'por_cotizar':
		case 'por_aprobar':
			if (ahora >= hora) return es({ tipo: 'plazo_pasado' });
			return es({ tipo: actual.estado === 'por_cotizar' ? 'esperando_costo' : 'aprobar_costo' }, puedeCambiar);
		case 'aprobado':
			if (ahora >= hora + HORA) return es({ tipo: 'plazo_pasado' });
			return es({ tipo: 'esperar_salida' }, puedeCambiar);
		case 'pedido':
			return es({ tipo: 'en_camino' });
		default:
			return es({ tipo: 'agendada' }, puedeCambiar);
	}
}
