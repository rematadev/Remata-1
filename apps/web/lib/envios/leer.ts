import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { aBloques, type ConfigEnvios, type Franja } from './config';

type Respuesta = PromiseLike<{ data: unknown; error: unknown }>;
/** Lo que se usa del cliente: estas tablas todavía no están en los tipos generados. */
type Cliente = { from(tabla: string): { select(columnas: string): { eq(columna: string, valor: string): Respuesta } } };

/** null si todavía no guardó nada. Lanza si no se pudo leer. */
export async function leerEnvios(vendedorId: string): Promise<ConfigEnvios | null> {
	const cliente = createBrowserSupabaseClient() as unknown as Cliente | null;
	if (!cliente) throw new Error('lectura');
	const filas = async <T>(tabla: string, columnas: string) => {
		const { data, error } = await cliente.from(tabla).select(columnas).eq('vendedor_id', vendedorId);
		if (error || !Array.isArray(data)) throw new Error('lectura');
		return data as T[];
	};
	const [[config], franjas] = await Promise.all([
		filas<{ direccion_retiro: string; paga: ConfigEnvios['paga']; retiro_en_persona: boolean }>(
			'envios_config', 'direccion_retiro, paga, retiro_en_persona'),
		filas<Franja>('envios_franjas', 'dia, desde, hasta'),
	]);
	if (!config) return null;
	return { direccion: config.direccion_retiro, paga: config.paga, retiro: config.retiro_en_persona, bloques: aBloques(franjas) };
}
