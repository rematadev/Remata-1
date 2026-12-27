import type { EnvioLeido } from './paso-vendedor';

export type Consulta = PromiseLike<{ data: unknown; error: unknown }> & {
	eq(columna: string, valor: unknown): Consulta;
	order(columna: string, opciones: { ascending: boolean }): Consulta;
	limit(n: number): Consulta;
};
/** Lo que se usa del cliente: estas tablas todavía no están en los tipos generados. */
export type ClienteLectura = {
	from(tabla: string): { select(columnas: string): Consulta };
	rpc(funcion: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
};

export async function filas<T>(consulta: Consulta): Promise<T[]> {
	const { data, error } = await consulta;
	if (error || !Array.isArray(data)) throw new Error('lectura');
	return data as T[];
}

export async function leerUltimoEnvio(cliente: ClienteLectura, ordenId: string): Promise<EnvioLeido | null> {
	const [envio] = await filas<EnvioLeido>(cliente.from('envios').select('id, horario, paga, estado, costo, falto, aprobado_en')
		.eq('orden_id', ordenId).order('numero', { ascending: false }).limit(1));
	return envio ? { ...envio, costo: envio.costo === null ? null : Number(envio.costo) } : null;
}

export const COLUMNAS_COORDINACION = 'modalidad, direccion, horario, paga_envio, confirmado_comprador_en, confirmado_vendedor_en, revision';
