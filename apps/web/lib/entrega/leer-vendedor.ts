import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import type { CoordinacionLeida, DatosEntrega, EnvioLeido } from './paso-vendedor';

export type VentaLeida = DatosEntrega & {
	comprador: string;
	direccionRetiro: string | null;
	/** Bolivianos. */
	monto: number;
	cuentas: { comision: number; neto: number; pagado_en: string } | null;
};

type Consulta = PromiseLike<{ data: unknown; error: unknown }> & {
	eq(columna: string, valor: unknown): Consulta;
	order(columna: string, opciones: { ascending: boolean }): Consulta;
	limit(n: number): Consulta;
};
/** Lo que se usa del cliente: estas tablas todavía no están en los tipos generados. */
type Cliente = {
	from(tabla: string): { select(columnas: string): Consulta };
	rpc(funcion: string): PromiseLike<{ data: unknown; error: unknown }>;
};

async function filas<T>(consulta: Consulta): Promise<T[]> {
	const { data, error } = await consulta;
	if (error || !Array.isArray(data)) throw new Error('lectura');
	return data as T[];
}

type FilaOrden = { estado: DatosEntrega['orden']['estado']; live_reserva_id: string | null; comprador_id: string; monto: number | string };
type FilaCobro = NonNullable<DatosEntrega['cobro']> & { comision: number | string; neto: number | string; created_at: string };

/** La venta vista por quien vende; null si no está a la vista. Lanza si no se pudo leer. */
export async function leerVenta(ordenId: string, vendedorId: string): Promise<VentaLeida | null> {
	const navegador = createBrowserSupabaseClient();
	if (!navegador) throw new Error('lectura');
	const cliente = navegador as unknown as Cliente;
	// Se listan las columnas: hay otras que no se pueden leer.
	const de = <T>(tabla: string, columnas: string) => filas<T>(cliente.from(tabla).select(columnas).eq('orden_id', ordenId));

	const [orden] = await filas<FilaOrden>(
		cliente.from('ordenes').select('estado, live_reserva_id, comprador_id, monto').eq('id', ordenId));
	if (!orden) return null;

	const [[coordinacion], [envio], [entrega], reclamos, [cobro], [config], franjas, [comprador], pagos] = await Promise.all([
		de<CoordinacionLeida>('coordinacion_entrega',
			'modalidad, direccion, horario, paga_envio, confirmado_comprador_en, confirmado_vendedor_en, revision'),
		filas<EnvioLeido>(cliente.from('envios').select('id, horario, paga, estado, costo, falto, aprobado_en')
			.eq('orden_id', ordenId).order('numero', { ascending: false }).limit(1)),
		de<NonNullable<DatosEntrega['entrega']>>('entregas', 'registrada_en, libera_en'),
		de<{ estado: string }>('reclamos', 'estado'),
		de<FilaCobro>('cobros', 'estado, comision, neto, created_at'),
		filas<{ direccion_retiro: string }>(cliente.from('envios_config').select('direccion_retiro').eq('vendedor_id', vendedorId)),
		filas<{ dia: number }>(cliente.from('envios_franjas').select('dia').eq('vendedor_id', vendedorId).limit(1)),
		filas<{ nombre_completo: string }>(cliente.from('perfiles_publicos').select('nombre_completo').eq('id', orden.comprador_id)),
		cliente.rpc('pagos_activos'),
	]);
	if (pagos.error) throw new Error('lectura');

	return {
		orden: { estado: orden.estado, live: orden.live_reserva_id !== null },
		pagosActivos: pagos.data === true,
		configurado: Boolean(config) && franjas.length > 0,
		coordinacion: coordinacion ?? null,
		envio: envio ? { ...envio, costo: envio.costo === null ? null : Number(envio.costo) } : null,
		entrega: entrega ?? null,
		reclamoAbierto: reclamos.some((r) => r.estado === 'abierto'),
		cobro: cobro ? { estado: cobro.estado } : null,
		comprador: comprador?.nombre_completo || 'Comprador',
		direccionRetiro: config?.direccion_retiro ?? null,
		monto: Number(orden.monto),
		cuentas: cobro ? { comision: Number(cobro.comision), neto: Number(cobro.neto), pagado_en: cobro.created_at } : null,
	};
}
