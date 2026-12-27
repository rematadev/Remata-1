import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { ordenarPuntos, type PuntoEntrega } from './config';

const TANDA = 50;

/** Lo que se usa del cliente: la tabla todavía no está en los tipos generados. */
type Cliente = {
	from(tabla: string): { select(columnas: string): { in(columna: string, valores: string[]): PromiseLike<{ data: unknown; error: unknown }> } };
};

/** Puntos de cada vendedor que tenga alguno. null si no se pudieron leer: la página abre sin esa parte. */
export async function leerPuntos(cliente: object, ids: string[]): Promise<Map<string, PuntoEntrega[]> | null> {
	const unicos = [...new Set(ids)];
	const tandas = Array.from({ length: Math.ceil(unicos.length / TANDA) }, (_, i) => unicos.slice(i * TANDA, (i + 1) * TANDA));
	try {
		const listas = await Promise.all(tandas.map(async (tanda) => {
			const { data, error } = await (cliente as Cliente).from('puntos_entrega')
				.select('vendedor_id, dia, desde, hasta, lugar').in('vendedor_id', tanda);
			if (error || !Array.isArray(data)) throw new Error('lectura');
			return data as (PuntoEntrega & { vendedor_id: string })[];
		}));
		const puntos = new Map<string, PuntoEntrega[]>();
		for (const { vendedor_id, dia, desde, hasta, lugar } of ordenarPuntos(listas.flat())) {
			puntos.set(vendedor_id, [...(puntos.get(vendedor_id) ?? []), { dia, desde, hasta, lugar }]);
		}
		return puntos;
	} catch {
		console.error('envios: no se pudieron leer los puntos de entrega');
		return null;
	}
}

/** Los propios. Lanza si no se pudieron leer: guardar pisaría la lista. */
export async function leerMisPuntos(vendedorId: string): Promise<PuntoEntrega[]> {
	const cliente = createBrowserSupabaseClient();
	const puntos = cliente && await leerPuntos(cliente, [vendedorId]);
	if (!puntos) throw new Error('lectura');
	return puntos.get(vendedorId) ?? [];
}
