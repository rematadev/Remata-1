import type { EstadoOrden } from '@/lib/supabase/types';

export type Parte = 'comprador' | 'vendedor';
export type EstadoEnvio = 'por_cotizar' | 'por_aprobar' | 'aprobado' | 'pedido' | 'entregado' | 'no_salio' | 'fallido' | 'cancelado';
export type EnvioLeido = {
	id: string; horario: string; paga: Parte; estado: EstadoEnvio;
	costo: number | null; falto: Parte | null; aprobado_en: string | null;
};
export type CoordinacionLeida = {
	modalidad: 'delivery' | 'pickup'; direccion: string | null; horario: string; paga_envio: Parte | null;
	confirmado_comprador_en: string | null; confirmado_vendedor_en: string | null; revision: number;
};
export type DatosEntrega = {
	orden: { estado: EstadoOrden; live: boolean };
	pagosActivos: boolean;
	/** El vendedor ya cargó sus días y horas. */
	configurado: boolean;
	coordinacion: CoordinacionLeida | null;
	/** El de número más alto. */
	envio: EnvioLeido | null;
	entrega: { registrada_en: string; libera_en: string } | null;
	reclamoAbierto: boolean;
	cobro: { estado: 'retenido' | 'frenado' | 'por_pagar' | 'pagado' | 'devuelto' } | null;
};

type Detalle =
	| { tipo: 'sin_horarios' | 'esperando_horario' | 'propuesta' | 'sin_pagar' | 'agendada' | 'cargar_costo'
		| 'esperar_aprobacion' | 'plazo_pasado' | 'entregado' | 'sin_respuesta' | 'reclamo' | 'devuelto' | 'cancelada' | 'cerrada' }
	| { tipo: 'pedir'; habilitado: boolean }
	| { tipo: 'entregar'; modo: 'yango' | 'retiro'; puedeFallar: boolean; puedeMarcar: boolean }
	| { tipo: 'acordado_anterior'; puedeMarcar: boolean }
	| { tipo: 'no_salio' | 'fallido'; falto: Parte | null }
	| { tipo: 'liberado'; enviado: boolean };

export type PasoVendedor = Detalle & { pagada: boolean; guardada: boolean; puedeCambiar: boolean };

const MINUTO = 60_000;

export function pasoVendedor(d: DatosEntrega, ahora: number): PasoVendedor {
	const { orden, coordinacion: c, envio, cobro, entrega } = d;
	const comun = {
		pagada: cobro !== null || orden.live,
		guardada: cobro?.estado === 'retenido' || cobro?.estado === 'frenado',
		puedeCambiar: false,
	};
	const es = (detalle: Detalle, puedeCambiar = false): PasoVendedor => ({ ...comun, ...detalle, puedeCambiar });

	if (cobro?.estado === 'devuelto') return es({ tipo: 'devuelto' });
	if (cobro?.estado === 'por_pagar' || cobro?.estado === 'pagado') return es({ tipo: 'liberado', enviado: cobro.estado === 'pagado' });
	if (d.reclamoAbierto) return es({ tipo: 'reclamo' });
	if (orden.estado === 'cancelada') return es({ tipo: 'cancelada' });
	if (entrega) return es({ tipo: ahora >= Date.parse(entrega.libera_en) ? 'sin_respuesta' : 'entregado' });
	if (orden.estado === 'completada' || orden.estado === 'entregado') return es({ tipo: 'cerrada' });

	if (!c?.confirmado_comprador_en || !c.confirmado_vendedor_en) {
		// Una sola confirmación es una propuesta del flujo anterior.
		if (c?.confirmado_comprador_en || c?.confirmado_vendedor_en) return es({ tipo: 'propuesta' });
		if (!d.configurado) return es({ tipo: 'sin_horarios' });
		if (c && envio && (envio.estado === 'no_salio' || envio.estado === 'fallido') && Date.parse(envio.horario) === Date.parse(c.horario)) {
			return es({ tipo: envio.estado, falto: envio.falto });
		}
		return es({ tipo: 'esperando_horario' });
	}

	const hora = Date.parse(c.horario);
	const puedeCambiar = ahora < hora && orden.estado !== 'en_camino';
	if (d.pagosActivos && !comun.pagada && orden.estado === 'pago_pendiente') return es({ tipo: 'sin_pagar' }, puedeCambiar);
	const puedeMarcar = cobro !== null;
	if (c.modalidad === 'pickup') {
		return ahora >= hora ? es({ tipo: 'entregar', modo: 'retiro', puedeFallar: false, puedeMarcar })
			: es({ tipo: 'agendada' }, puedeCambiar);
	}
	if (!c.paga_envio) return es({ tipo: 'acordado_anterior', puedeMarcar }, puedeCambiar);

	const actual = envio && Date.parse(envio.horario) === hora ? envio : null;
	switch (actual?.estado) {
		case 'por_cotizar':
		case 'por_aprobar':
			if (ahora >= hora) return es({ tipo: 'plazo_pasado' });
			return es({ tipo: actual.estado === 'por_cotizar' ? 'cargar_costo' : 'esperar_aprobacion' }, puedeCambiar);
		case 'aprobado':
			if (ahora >= hora + 60 * MINUTO) return es({ tipo: 'plazo_pasado' });
			return es({ tipo: 'pedir', habilitado: ahora >= hora - 15 * MINUTO }, puedeCambiar);
		case 'pedido':
			return es({ tipo: 'entregar', modo: 'yango', puedeFallar: ahora >= hora, puedeMarcar });
		default:
			return es({ tipo: 'agendada' }, puedeCambiar);
	}
}
