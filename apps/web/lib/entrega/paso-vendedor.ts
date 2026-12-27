import type { EstadoOrden } from '@/lib/supabase/types';
import { plazoVencido } from './plazo';

/** Lo que eligió quien compra. Sin `forma` todavía no eligió. */
export type CoordinacionLeida = {
	forma: 'punto' | 'coordinar' | null; horario: string | null; horario_fin: string | null; lugar: string | null;
};
export type DatosEntrega = {
	orden: { estado: EstadoOrden; live: boolean; vencePagoEn?: string | null; sinPago?: boolean };
	pagosActivos: boolean;
	coordinacion: CoordinacionLeida | null;
	entrega: { registrada_en: string; libera_en: string } | null;
	reclamoAbierto: boolean;
	cobro: { estado: 'retenido' | 'frenado' | 'por_pagar' | 'pagado' | 'devuelto' } | null;
};

type Detalle =
	| { tipo: 'sin_pagar' | 'plazo_vencido' | 'entregado' | 'sin_respuesta' | 'reclamo' | 'devuelto' | 'cancelada' | 'cerrada' }
	| { tipo: 'por_entregar'; puedeMarcar: boolean }
	| { tipo: 'liberado'; enviado: boolean };

export type PasoVendedor = Detalle & { pagada: boolean; guardada: boolean };

export function pasoVendedor(d: DatosEntrega, ahora: number): PasoVendedor {
	const { orden, cobro, entrega } = d;
	const comun = {
		pagada: cobro !== null || orden.live,
		guardada: cobro?.estado === 'retenido' || cobro?.estado === 'frenado',
	};
	const es = (detalle: Detalle): PasoVendedor => ({ ...comun, ...detalle });

	// Un pago tardío no cambia lo que pasó: la venta se canceló.
	if (orden.sinPago) return es({ tipo: 'cancelada' });
	if (cobro?.estado === 'devuelto') return es({ tipo: 'devuelto' });
	if (cobro?.estado === 'por_pagar' || cobro?.estado === 'pagado') return es({ tipo: 'liberado', enviado: cobro.estado === 'pagado' });
	if (d.reclamoAbierto) return es({ tipo: 'reclamo' });
	if (orden.estado === 'cancelada') return es({ tipo: 'cancelada' });
	if (entrega) return es({ tipo: ahora >= Date.parse(entrega.libera_en) ? 'sin_respuesta' : 'entregado' });
	if (orden.estado === 'completada' || orden.estado === 'entregado') return es({ tipo: 'cerrada' });
	if (!comun.pagada && d.pagosActivos) return es({ tipo: plazoVencido(orden.vencePagoEn, ahora) ? 'plazo_vencido' : 'sin_pagar' });
	return es({ tipo: 'por_entregar', puedeMarcar: cobro !== null });
}
