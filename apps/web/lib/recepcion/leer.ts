import type { ClientePagos } from '@/lib/pagos/base';
import type { EstadoOrden } from '@/lib/supabase/types';

export type Entrega = { foto_path: string | null; registrada_en: string; libera_en: string };
export type Reclamo = {
	motivo: string; texto: string | null; fotos: string[]; estado: string; created_at: string;
	vendedor_vence_en: string; remata_vence_en: string;
	version_texto: string | null; version_fotos: string[]; version_en: string | null;
};
export type Resolucion = { decision: 'pagar_vendedor' | 'devolver_comprador'; explicacion: string; created_at: string };
export type Fase = 'camino' | 'entregado' | 'revision' | 'terminado' | 'devolucion' | 'cancelada';

export type Compra = {
	orden: { estado: EstadoOrden };
	pago: { monto: number; moneda: string; pagado_en: string | null };
	/** La devolución ya se hizo. */
	devuelta: boolean;
	fase: Fase;
	entrega: Entrega | null;
	reclamo: Reclamo | null;
	resolucion: Resolucion | null;
};

type FilaPago = { estado: string; monto: number | string; moneda: string; pagado_en: string | null };

async function filas<T>(consulta: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
	const { data, error } = await consulta;
	if (error) throw new Error(error.message);
	return (data ?? []) as T[];
}

/** La compra de una orden pagada con QR; null si no se pagó así. Lanza si no se pudo leer. */
export async function leerCompra(cliente: ClientePagos, ordenId: string): Promise<Compra | null> {
	const [orden] = await filas<Compra['orden'] & { live_reserva_id: string | null }>(
		cliente.from('ordenes').select('estado, live_reserva_id').eq('id', ordenId));
	if (!orden) return null;

	// El pago de un live cuelga de la reserva, no de la orden. Se listan columnas: hay otras ilegibles.
	const pagos = await filas<FilaPago>(cliente.from('pagos').select('estado, monto, moneda, pagado_en')
		.eq(orden.live_reserva_id ? 'live_reserva_id' : 'orden_id', orden.live_reserva_id ?? ordenId)
		.in('estado', ['pagado', 'a_devolver', 'devuelto']));
	if (!pagos.length) return null;

	const de = <T>(tabla: string, columnas: string) => filas<T>(cliente.from(tabla).select(columnas).eq('orden_id', ordenId));
	const [[entrega], [reclamo], [resolucion]] = await Promise.all([
		de<Entrega>('entregas', 'foto_path, registrada_en, libera_en'),
		de<Reclamo>('reclamos', 'motivo, texto, fotos, estado, created_at, vendedor_vence_en, remata_vence_en, version_texto, version_fotos, version_en'),
		de<Resolucion>('resoluciones', 'decision, explicacion, created_at'),
	]);

	const pagado = pagos.find((p) => p.estado === 'pagado');
	const devolver = resolucion?.decision === 'devolver_comprador' || !pagado;
	const devueltos = pagos.filter((p) => p.estado !== 'pagado');
	const pago = (devolver ? devueltos[0] : pagado) ?? pagos[0];

	const fase: Fase = devolver ? 'devolucion'
		: orden.estado === 'completada' || resolucion || reclamo?.estado === 'cerrado_comprador' ? 'terminado'
		: orden.estado === 'cancelada' ? 'cancelada'
		: reclamo?.estado === 'abierto' ? 'revision'
		: entrega ? 'entregado'
		: 'camino';

	return {
		orden,
		pago: { monto: Number(pago.monto), moneda: pago.moneda, pagado_en: pago.pagado_en },
		devuelta: devueltos.length > 0 && devueltos.every((p) => p.estado === 'devuelto'),
		fase,
		entrega: entrega ?? null,
		reclamo: reclamo ?? null,
		resolucion: resolucion ?? null,
	};
}
