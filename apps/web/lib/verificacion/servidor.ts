import { createServerSupabaseClient } from '@/lib/supabase/server';
import { interpretarVerificacion, type Verificacion } from './estado';

/** null si no se pudo leer: el resto de la página no depende de esto. */
export async function miVerificacion(): Promise<Verificacion | null> {
	try {
		const supabase = await createServerSupabaseClient();
		if (!supabase) return null;
		// `mi_verificacion` todavía no está en los tipos generados.
		const { data, error } = await (supabase as unknown as {
			rpc(f: string): PromiseLike<{ data: unknown; error: unknown }>;
		}).rpc('mi_verificacion');
		return error ? null : interpretarVerificacion(data);
	} catch {
		return null;
	}
}
