import type { ClientePagos } from '@/lib/pagos/base';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { leerCompra, type Compra } from './leer';

/** null deja la página como siempre: sin pago con QR, o si no se pudo leer. */
export async function getCompraQr(ordenId: string): Promise<Compra | null> {
	const cliente = await createServerSupabaseClient();
	if (!cliente) return null;
	try {
		return await leerCompra(cliente as unknown as ClientePagos, ordenId);
	} catch (error) {
		console.error('recepción: no se pudo leer la compra', error instanceof Error ? error.message : error);
		return null;
	}
}
