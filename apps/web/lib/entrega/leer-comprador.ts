import type { ClientePagos } from '@/lib/pagos/base';
import { leerCompra } from '@/lib/recepcion/leer';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { COLUMNAS_COORDINACION, filas, leerUltimoEnvio, type ClienteLectura } from './consulta';
import type { DatosCompra } from './paso-comprador';
import type { CoordinacionLeida } from './paso-vendedor';

type FilaOrden = { estado: DatosCompra['orden']['estado']; live_reserva_id: string | null; monto: number | string };

/** La compra vista por quien compra; null si no está a la vista. Lanza si no se pudo leer. */
export async function leerEntregaCompra(ordenId: string): Promise<DatosCompra | null> {
	const navegador = createBrowserSupabaseClient();
	if (!navegador) throw new Error('lectura');
	const cliente = navegador as unknown as ClienteLectura;

	const [orden] = await filas<FilaOrden>(cliente.from('ordenes').select('estado, live_reserva_id, monto').eq('id', ordenId));
	if (!orden) return null;

	const [[coordinacion], envio, compra, pagos] = await Promise.all([
		filas<CoordinacionLeida>(cliente.from('coordinacion_entrega').select(COLUMNAS_COORDINACION).eq('orden_id', ordenId)),
		leerUltimoEnvio(cliente, ordenId),
		leerCompra(navegador as unknown as ClientePagos, ordenId),
		cliente.rpc('pagos_activos'),
	]);
	if (pagos.error) throw new Error('lectura');

	const live = orden.live_reserva_id !== null;
	let direccionRetiro: string | null = null;
	if (coordinacion?.modalidad === 'pickup' && coordinacion.confirmado_comprador_en && (live || compra)) {
		const { data, error } = await cliente.rpc('direccion_retiro', { p_orden_id: ordenId });
		if (error) throw new Error('lectura');
		const r = data as { ok?: boolean; direccion?: string } | null;
		if (r?.ok) direccionRetiro = r.direccion ?? null;
	}

	return {
		orden: { estado: orden.estado, live },
		pagosActivos: pagos.data === true,
		monto: Number(orden.monto),
		compra,
		coordinacion: coordinacion ?? null,
		envio,
		direccionRetiro,
	};
}
