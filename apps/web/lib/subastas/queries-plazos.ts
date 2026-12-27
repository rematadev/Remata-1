import type { ClientePagos } from '@/lib/pagos/base';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { EstadoOrden } from '@/lib/supabase/types';

export type OrdenPlazo = {
	id: string; estado: EstadoOrden; vencePagoEn: string | null; sinPago: boolean; canceladaEn: string | null; republicadoId: string | null;
};
export type PagoDeOrden = { entro: boolean; qrVence: string | null };

async function cliente() {
	return (await createServerSupabaseClient()) as unknown as ClientePagos | null;
}

/** Las órdenes de estas subastas, por subasta. RLS deja ver solo las propias. */
export async function getOrdenesDeSubastas(subastaIds: string[]): Promise<Map<string, OrdenPlazo>> {
	const supabase = subastaIds.length ? await cliente() : null;
	if (!supabase) return new Map();
	const { data, error } = await supabase.from('ordenes')
		.select('id, subasta_id, estado, vence_pago_en, motivo_cancelacion, cancelada_en, republicado_id').in('subasta_id', subastaIds);
	if (error) console.error('no se pudieron leer las órdenes', error.message);
	const filas = (data ?? []) as {
		id: string; subasta_id: string; estado: EstadoOrden; vence_pago_en: string | null;
		motivo_cancelacion: string | null; cancelada_en: string | null; republicado_id: string | null;
	}[];
	return new Map(filas.map((f) => [f.subasta_id, {
		id: f.id, estado: f.estado, vencePagoEn: f.vence_pago_en,
		sinPago: f.motivo_cancelacion === 'sin_pago', canceladaEn: f.cancelada_en, republicadoId: f.republicado_id,
	}]));
}

/** Los pagos propios de estas órdenes. null si no se pudieron leer. */
export async function getPagosDeOrdenes(compradorId: string, ordenIds: string[]): Promise<Map<string, PagoDeOrden> | null> {
	const supabase = ordenIds.length ? await cliente() : null;
	if (!supabase) return new Map();
	// Se listan las columnas: hay otras que no se pueden leer.
	const { data, error } = await supabase.from('pagos').select('orden_id, estado, vence_en')
		.eq('comprador_id', compradorId).in('orden_id', ordenIds);
	if (error) {
		console.error('no se pudieron leer los pagos', error.message);
		return null;
	}
	const pagos = new Map<string, PagoDeOrden>();
	for (const f of (data ?? []) as { orden_id: string; estado: string; vence_en: string }[]) {
		const previo = pagos.get(f.orden_id) ?? { entro: false, qrVence: null };
		if (['pagado', 'a_devolver', 'devuelto'].includes(f.estado)) previo.entro = true;
		if (f.estado === 'pendiente' && (!previo.qrVence || f.vence_en > previo.qrVence)) previo.qrVence = f.vence_en;
		pagos.set(f.orden_id, previo);
	}
	return pagos;
}
