const TANDA = 200;

type ClienteRpc = {
	rpc(funcion: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
};

/** Vendedores que pagan el Yango. Ante cualquier falla devuelve vacío: la página abre sin la etiqueta. */
export async function vendedoresEnvioGratis(cliente: object, ids: string[]): Promise<Set<string>> {
	const unicos = [...new Set(ids)];
	const tandas = Array.from({ length: Math.ceil(unicos.length / TANDA) }, (_, i) => unicos.slice(i * TANDA, (i + 1) * TANDA));
	try {
		const listas = await Promise.all(tandas.map(async (tanda) => {
			// La función todavía no está en los tipos generados.
			const { data, error } = await (cliente as ClienteRpc).rpc('vendedores_envio_gratis', { p_vendedores: tanda });
			if (error || !Array.isArray(data)) throw new Error('respuesta inválida');
			return data as string[];
		}));
		return new Set(listas.flat());
	} catch {
		console.error('envios: vendedores_envio_gratis falló');
		return new Set();
	}
}
