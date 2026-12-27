import type { CoordinacionLeida, DatosEntrega, EnvioLeido } from '@/lib/entrega/paso-vendedor';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

export type EstadoCobro = 'retenido' | 'frenado' | 'por_pagar' | 'pagado' | 'devuelto';
export type Reclamo = {
	motivo: 'no_llego' | 'roto' | 'no_es_lo_que_compre' | 'falta_algo';
	/** Solo puede faltar en "no llegó". */
	texto: string | null;
	fotos: string[];
	estado: 'abierto' | 'cerrado_comprador' | 'resuelto_vendedor' | 'resuelto_comprador';
	vendedor_vence_en: string;
	remata_vence_en: string;
	version_texto: string | null;
	version_fotos: string[];
	version_en: string | null;
};
export type Cobro = {
	ordenId: string;
	estado: EstadoCobro;
	/** Dinero en centavos, para sumar sin errores de coma flotante. */
	monto: number;
	comision: number;
	neto: number;
	pagadoEn: string | null;
	/** null si la orden es de un live. */
	subastaId: string | null;
	ordenEstado: DatosEntrega['orden']['estado'];
	titulo: string;
	foto: string | null;
	comprador: string;
	entrega: DatosEntrega['entrega'];
	coordinacion: CoordinacionLeida | null;
	envio: EnvioLeido | null;
	reclamo: Reclamo | null;
	agregados: { texto: string; fotos: string[]; created_at: string }[];
	explicacion: string | null;
	/** Ya se creó una publicación nueva con este producto devuelto. */
	republicado: boolean;
};
export type Lectura = { suspendida: boolean; configurado: boolean; cobros: Cobro[] };

type Respuesta = { data: unknown; error: unknown };
type Consulta = PromiseLike<Respuesta> & {
	eq(columna: string, valor: unknown): Consulta;
	in(columna: string, valores: unknown[]): Consulta;
	order(columna: string, opciones: { ascending: boolean }): Consulta;
	limit(n: number): Consulta;
};
/** Lo que se usa del cliente: estas tablas todavía no están en los tipos generados. */
type ClienteMisCobros = {
	from(tabla: string): { select(columnas: string): Consulta };
	rpc(funcion: string): PromiseLike<Respuesta>;
};

type FilaCobro = {
	orden_id: string; estado: EstadoCobro; monto: number; comision: number; neto: number; pagado_en: string | null;
	republicado_id: string | null;
};
type FilaOrden = { id: string; subasta_id: string | null; producto_id: string; comprador_id: string; estado: Cobro['ordenEstado'] };

const COLUMNAS = 'orden_id, estado, monto, comision, neto, pagado_en, republicado_id, updated_at';
export const TERMINADOS_MAXIMO = 20;

export const centavos = (monto: number) => Math.round(Number(monto) * 100);

export function bs(c: number) {
	const decimales = c % 100 ? 2 : 0;
	return `Bs ${(c / 100).toLocaleString('es-BO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })}`;
}

async function filas<T>(consulta: Consulta): Promise<T[]> {
	const { data, error } = await consulta;
	if (error || !Array.isArray(data)) throw new Error('lectura');
	return data as T[];
}

async function leer(cliente: ClienteMisCobros, usuarioId: string): Promise<Lectura> {
	// Con la cuenta suspendida la base no deja leer: sin preguntar parecería que no hay cobros.
	const cuenta = await cliente.rpc('mi_cuenta_remata_habilitada');
	if (cuenta.error) throw new Error('lectura');
	if (cuenta.data !== true) return { suspendida: true, configurado: false, cobros: [] };

	const mios = () => cliente.from('cobros').select(COLUMNAS).eq('vendedor_id', usuarioId);
	const [abiertos, terminados] = await Promise.all([
		filas<FilaCobro>(mios().in('estado', ['retenido', 'frenado', 'por_pagar'])),
		filas<FilaCobro>(mios().in('estado', ['pagado', 'devuelto']).order('updated_at', { ascending: false }).limit(TERMINADOS_MAXIMO)),
	]);
	const cobros = [...abiertos, ...terminados];
	if (!cobros.length) return { suspendida: false, configurado: false, cobros: [] };

	const ids = cobros.map((c) => c.orden_id);
	const deOrdenes = <T>(tabla: string, columnas: string) => filas<T>(cliente.from(tabla).select(`orden_id, ${columnas}`).in('orden_id', ids));
	const mias = (tabla: string) => filas<unknown>(cliente.from(tabla).select('vendedor_id').eq('vendedor_id', usuarioId).limit(1));
	const [ordenes, entregas, reclamos, agregados, resoluciones, coordinaciones, envios, config, franjas] = await Promise.all([
		filas<FilaOrden>(cliente.from('ordenes').select('id, subasta_id, producto_id, comprador_id, estado').in('id', ids)),
		deOrdenes<NonNullable<Cobro['entrega']> & { orden_id: string }>('entregas', 'registrada_en, libera_en'),
		deOrdenes<Reclamo & { orden_id: string }>('reclamos',
			'motivo, texto, fotos, estado, vendedor_vence_en, remata_vence_en, version_texto, version_fotos, version_en'),
		filas<Cobro['agregados'][number] & { orden_id: string }>(
			cliente.from('reclamo_agregados').select('orden_id, texto, fotos, created_at').in('orden_id', ids)),
		deOrdenes<{ orden_id: string; explicacion: string }>('resoluciones', 'explicacion'),
		deOrdenes<CoordinacionLeida & { orden_id: string }>('coordinacion_entrega',
			'modalidad, direccion, horario, paga_envio, confirmado_comprador_en, confirmado_vendedor_en, revision'),
		filas<EnvioLeido & { orden_id: string }>(cliente.from('envios')
			.select('orden_id, id, horario, paga, estado, costo, falto, aprobado_en').in('orden_id', ids).order('numero', { ascending: false })),
		mias('envios_config'),
		mias('envios_franjas'),
	]);
	const [productos, perfiles] = await Promise.all([
		filas<{ id: string; titulo: string; fotos: unknown }>(
			cliente.from('productos').select('id, titulo, fotos').in('id', ordenes.map((o) => o.producto_id))),
		filas<{ id: string; nombre_completo: string }>(
			cliente.from('perfiles_publicos').select('id, nombre_completo').in('id', ordenes.map((o) => o.comprador_id))),
	]);

	const porOrden = <T extends { orden_id: string }>(lista: T[]) => new Map(lista.map((f) => [f.orden_id, f]));
	const entrega = porOrden(entregas);
	const reclamo = porOrden(reclamos);
	const resolucion = porOrden(resoluciones);
	const orden = new Map(ordenes.map((o) => [o.id, o]));
	const coordinacion = porOrden(coordinaciones);
	// Vienen del más nuevo al más viejo: al revés, queda el último de cada orden.
	const envio = porOrden([...envios].reverse());
	const producto = new Map(productos.map((p) => [p.id, p]));
	const nombre = new Map(perfiles.map((p) => [p.id, p.nombre_completo]));
	agregados.sort((a, b) => a.created_at.localeCompare(b.created_at));

	return {
		suspendida: false,
		configurado: config.length > 0 && franjas.length > 0,
		cobros: cobros.map((c) => {
			const o = orden.get(c.orden_id);
			const p = o && producto.get(o.producto_id);
			const foto: unknown = Array.isArray(p?.fotos) ? p.fotos[0] : null;
			return {
				ordenId: c.orden_id,
				estado: c.estado,
				monto: centavos(c.monto),
				comision: centavos(c.comision),
				neto: centavos(c.neto),
				pagadoEn: c.pagado_en,
				subastaId: o?.subasta_id ?? null,
				ordenEstado: o?.estado ?? 'coordinando',
				titulo: p?.titulo ?? 'Producto',
				foto: typeof foto === 'string' ? foto : null,
				comprador: (o && nombre.get(o.comprador_id)) || 'Comprador',
				entrega: entrega.get(c.orden_id) ?? null,
				coordinacion: coordinacion.get(c.orden_id) ?? null,
				envio: envio.get(c.orden_id) ?? null,
				reclamo: reclamo.get(c.orden_id) ?? null,
				agregados: agregados.filter((a) => a.orden_id === c.orden_id),
				explicacion: resolucion.get(c.orden_id)?.explicacion ?? null,
				republicado: Boolean(c.republicado_id),
			};
		}),
	};
}

/** null si no se pudo leer. */
export async function leerMisCobros(usuarioId: string): Promise<Lectura | null> {
	const cliente = createBrowserSupabaseClient();
	if (!cliente) return null;
	try {
		return await leer(cliente as unknown as ClienteMisCobros, usuarioId);
	} catch {
		console.error('cobros: no se pudieron leer');
		return null;
	}
}
