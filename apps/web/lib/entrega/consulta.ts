export type Consulta = PromiseLike<{ data: unknown; error: unknown }> & {
	eq(columna: string, valor: unknown): Consulta;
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

export const COLUMNAS_COORDINACION = 'forma, horario, horario_fin, lugar';
