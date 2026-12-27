import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { COLUMNAS_COORDINACION, filas, type ClienteLectura } from './consulta';
import type { CoordinacionLeida, DatosEntrega } from './paso-vendedor';

export type VentaLeida = DatosEntrega & {
	comprador: string;
	republicadoId?: string | null;
	/** Bolivianos. */
	monto: number;
	cuentas: { comision: number; neto: number; pagado_en: string } | null;
};

type FilaOrden = {
	estado: DatosEntrega['orden']['estado']; live_reserva_id: string | null; comprador_id: string; monto: number | string;
	vence_pago_en: string | null; motivo_cancelacion: string | null; republicado_id: string | null;
};
type FilaCobro = NonNullable<DatosEntrega['cobro']> & { comision: number | string; neto: number | string; created_at: string };

/** La venta vista por quien vende; null si no está a la vista. Lanza si no se pudo leer. */
export async function leerVenta(ordenId: string): Promise<VentaLeida | null> {
	const navegador = createBrowserSupabaseClient();
	if (!navegador) throw new Error('lectura');
	const cliente = navegador as unknown as ClienteLectura;
	// Se listan las columnas: hay otras que no se pueden leer.
	const de = <T>(tabla: string, columnas: string) => filas<T>(cliente.from(tabla).select(columnas).eq('orden_id', ordenId));

	const [orden] = await filas<FilaOrden>(
		cliente.from('ordenes').select('estado, live_reserva_id, comprador_id, monto, vence_pago_en, motivo_cancelacion, republicado_id').eq('id', ordenId));
	if (!orden) return null;

	const [[coordinacion], [entrega], reclamos, [cobro], [comprador], pagos] = await Promise.all([
		de<CoordinacionLeida>('coordinacion_entrega', COLUMNAS_COORDINACION),
		de<NonNullable<DatosEntrega['entrega']>>('entregas', 'registrada_en, libera_en'),
		de<{ estado: string }>('reclamos', 'estado'),
		de<FilaCobro>('cobros', 'estado, comision, neto, created_at'),
		filas<{ nombre_completo: string }>(cliente.from('perfiles_publicos').select('nombre_completo').eq('id', orden.comprador_id)),
		cliente.rpc('pagos_activos'),
	]);
	if (pagos.error) throw new Error('lectura');

	return {
		orden: {
			estado: orden.estado, live: orden.live_reserva_id !== null,
			vencePagoEn: orden.vence_pago_en, sinPago: orden.motivo_cancelacion === 'sin_pago',
		},
		republicadoId: orden.republicado_id,
		pagosActivos: pagos.data === true,
		coordinacion: coordinacion ?? null,
		entrega: entrega ?? null,
		reclamoAbierto: reclamos.some((r) => r.estado === 'abierto'),
		cobro: cobro ? { estado: cobro.estado } : null,
		comprador: comprador?.nombre_completo || 'Comprador',
		monto: Number(orden.monto),
		cuentas: cobro ? { comision: Number(cobro.comision), neto: Number(cobro.neto), pagado_en: cobro.created_at } : null,
	};
}
