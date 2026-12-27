import { hoyLaPaz } from '@/lib/cobros/fechas';
import type { EstadoEnvio, Parte } from '@/lib/entrega/paso-vendedor';
import { uuid } from '@/lib/lives/carga-rapida/foto';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

export type Numeros = { qr_creados: number; pagados: number; pendientes: number; vencidos: number; retenido: number };
export type EnvioCaso = {
	horario: string;
	estado: EstadoEnvio;
	paga: Parte;
	costo: number | null;
	falto: Parte | null;
	aprobado_en: string | null;
	pedido_en: string | null;
};
export type CasoOrden = {
	tipo: 'reclamo' | 'vendedor_suspendido' | 'sin_respuesta' | 'envios_fallidos' | 'sin_movimiento';
	orden_id: string;
	titulo: string;
	monto: number;
	comision: number;
	neto: number;
	comprador_nombre: string;
	vendedor_nombre: string;
	motivo: 'no_llego' | 'roto' | 'no_es_lo_que_compre' | 'falta_algo' | null;
	texto: string | null;
	fotos: string[] | null;
	creado_en: string | null;
	agregados: { texto: string; fotos: string[]; creado_en: string }[];
	version_texto: string | null;
	version_fotos: string[] | null;
	version_en: string | null;
	vendedor_vence_en: string | null;
	remata_vence_en: string | null;
	foto_entrega: string | null;
	entregada_en: string | null;
	libera_en: string | null;
	pagado_en: string;
	modalidad: string | null;
	direccion: string | null;
	horario: string | null;
	faltas_comprador: number;
	faltas_vendedor: number;
	/** Un registro por intento, del primero al último. */
	envios: EnvioCaso[];
};
export type CasoDevolucion = {
	tipo: 'devolucion';
	origen: 'pago_tardio' | 'resolucion';
	pago_id: string;
	titulo: string;
	monto: number;
	comprador_nombre: string;
	creado_en: string;
};
export type CasoQr = {
	tipo: 'qr';
	qr_id: string;
	vendedor_nombre: string;
	vendedor_usuario: string | null;
	de_otra_persona: boolean;
	titular_nombre: string | null;
	imagen_path: string;
	contenido: string;
	vence_en: string;
	enviado_en: string;
	revision_vence_en: string;
	rechazos_previos: number;
	es_cambio: boolean;
	retenido: number;
	cuenta_suspendida: boolean;
	puede_revisar: boolean;
};
/** Plata liberada que no sale: no hay un QR que sirva o la cuenta está suspendida. */
export type CasoSinPago = {
	tipo: 'sin_pago';
	orden_id: string;
	vendedor_nombre: string;
	neto: number;
	liberado_en: string;
	falta: 'vencido' | 'sin_qr' | 'faltan_fotos' | 'en_revision' | 'rechazado' | 'suspendida';
};
export type Caso = (CasoOrden | CasoDevolucion | CasoQr | CasoSinPago) & { clave: string };

export type Fallo = { ok: false; codigo: string | null; error: string };
export type Hecho = { ok: true; data: Record<string, unknown> } | Fallo;
export type Panel = { ok: true; numeros: Numeros; casos: Caso[] } | Fallo;
export type Accion = 'resolver_caso' | 'marcar_pago_devuelto' | 'aprobar_qr_cobro' | 'rechazar_qr_cobro' | 'abrir_foto_qr';

type Respuesta = { data: unknown; error: unknown };
type Consulta = PromiseLike<Respuesta> & {
	eq(columna: string, valor: unknown): Consulta;
	in(columna: string, valores: unknown[]): Consulta;
};
type Canal = {
	on(tipo: 'postgres_changes', filtro: { event: '*'; schema: 'public'; table: string }, fn: () => void): Canal;
	subscribe(fn: (estado: string) => void): unknown;
};
/** Lo que se usa del cliente: estas funciones todavía no están en los tipos generados. */
type ClienteAdmin = {
	rpc(funcion: string, args?: Record<string, unknown>): PromiseLike<Respuesta>;
	from(tabla: string): { select(columnas: string): Consulta };
	storage: { from(bucket: string): { download(ruta: string): Promise<{ data: Blob | null; error: unknown }> } };
	channel(nombre: string): Canal;
	removeChannel(canal: Canal): unknown;
	realtime: { setAuth(): Promise<void> };
};

const SIN_RESPUESTA = 'No pudimos completar la acción. Revisá tu conexión y volvé a intentar.';
const SIN_LECTURA = 'No pudimos cargar los pagos. Revisá tu conexión y volvé a intentar.';

type FilaCobro = { orden_id: string; vendedor_id: string; neto: number; liberado_en: string };
type FilaQr = {
	vendedor_id: string; estado: string; vence_en: string; rige_desde: string | null; aprobado_en: string | null; created_at: string;
};

/** La misma regla que `moderacion.qr_vigente` y el motivo de espera de `mi_qr_cobro`. Null: hay uno que sirve. */
function faltaQr(qrs: FilaQr[]): CasoSinPago['falta'] | null {
	const ahora = Date.now();
	const vigente = qrs
		.filter((q) => q.estado === 'aprobado' && q.rige_desde && Date.parse(q.rige_desde) <= ahora)
		.sort((a, b) => Date.parse(b.rige_desde!) - Date.parse(a.rige_desde!) || Date.parse(b.aprobado_en!) - Date.parse(a.aprobado_en!))[0];
	if (vigente && vigente.vence_en > hoyLaPaz()) return null;
	const nuevo = qrs
		.filter((q) => q.estado !== 'cancelado' && q !== vigente && (!vigente || Date.parse(q.created_at) > Date.parse(vigente.created_at)))
		.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
	if (nuevo?.estado === 'faltan_fotos' || nuevo?.estado === 'en_revision' || nuevo?.estado === 'rechazado') return nuevo.estado;
	return vigente ? 'vencido' : 'sin_qr';
}

export const venceEn = (c: Caso) =>
	c.tipo === 'reclamo' ? c.remata_vence_en : c.tipo === 'qr' ? c.revision_vence_en : null;

export function desdeCuando(c: Caso): string {
	if (c.tipo === 'qr') return c.enviado_en;
	if (c.tipo === 'devolucion') return c.creado_en;
	if (c.tipo === 'sin_pago') return c.liberado_en;
	return c.creado_en ?? c.libera_en ?? c.pagado_en;
}

/** Primero lo que tiene plazo, por vencimiento; después el resto, lo más viejo arriba. */
function ordenar(a: Caso, b: Caso) {
	const [va, vb] = [venceEn(a), venceEn(b)];
	if (va && vb) return Date.parse(va) - Date.parse(vb);
	if (va || vb) return va ? -1 : 1;
	return Date.parse(desdeCuando(a)) - Date.parse(desdeCuando(b));
}

export function crearFuenteAdmin(cliente: ClienteAdmin) {
	// Nunca se registran argumentos ni respuestas: llevan el carnet, rutas de fotos y textos de reclamos.
	async function accion(funcion: string, args?: Record<string, unknown>): Promise<Hecho> {
		try {
			const { data, error } = await cliente.rpc(funcion, args);
			if (!error && data && typeof data === 'object') {
				const r = data as Record<string, unknown>;
				if (r.ok === true) return { ok: true, data: r };
				return {
					ok: false,
					codigo: typeof r.codigo === 'string' ? r.codigo : null,
					error: typeof r.error === 'string' ? r.error : SIN_RESPUESTA,
				};
			}
		} catch {
			// Sin red: se trata igual que una respuesta vacía.
		}
		console.error(`admin: ${funcion} falló`);
		return { ok: false, codigo: null, error: SIN_RESPUESTA };
	}

	async function filas<T>(consulta: PromiseLike<Respuesta>): Promise<T[]> {
		const { data, error } = await consulta;
		if (error || !Array.isArray(data)) throw new Error('lectura');
		return data as T[];
	}

	async function sinPago(): Promise<CasoSinPago[]> {
		const cobros = await filas<FilaCobro>(
			cliente.from('cobros').select('orden_id, vendedor_id, neto, liberado_en').eq('estado', 'por_pagar'),
		);
		if (!cobros.length) return [];
		const ids = [...new Set(cobros.map((c) => c.vendedor_id))];
		const qrs = await filas<FilaQr>(
			cliente.from('qr_vendedor').select('vendedor_id, estado, vence_en, rige_desde, aprobado_en, created_at').in('vendedor_id', ids),
		);
		const falta = new Map(ids.map((id) => [id, faltaQr(qrs.filter((q) => q.vendedor_id === id))]));
		// El administrador no lee perfiles ajenos: el nombre sale de la búsqueda de cuentas.
		const cuentas = new Map(await Promise.all(ids.map(async (id) => {
			const [cuenta] = await filas<{ id: string; nombre: string; estado: string }>(
				cliente.rpc('buscar_cuentas_admin', { p_busqueda: id }),
			);
			return [id, cuenta] as const;
		})));
		return cobros.flatMap((c) => {
			const cuenta = cuentas.get(c.vendedor_id);
			const motivo = cuenta && cuenta.estado !== 'habilitada' ? 'suspendida' as const : falta.get(c.vendedor_id);
			if (!motivo) return [];
			return [{
				tipo: 'sin_pago' as const, orden_id: c.orden_id, vendedor_nombre: cuenta?.nombre ?? 'Quien vende',
				neto: c.neto, liberado_en: c.liberado_en, falta: motivo,
			}];
		});
	}

	return {
		accion: (funcion: Accion, args: Record<string, unknown>) => accion(funcion, args),
		async leer(): Promise<Panel> {
			try {
				const [casos, numeros, qrs, pendientes] = await Promise.all([
					accion('casos_remata'), accion('numeros_remata'), accion('qr_por_comprobar'), sinPago(),
				]);
				if (!casos.ok) return casos;
				if (!numeros.ok) return numeros;
				if (!qrs.ok) return qrs;
				const todos: Caso[] = [
					...(casos.data.casos as (CasoOrden | CasoDevolucion)[]).map((c) => ({
						...c, clave: c.tipo === 'devolucion' ? `pago:${c.pago_id}` : `orden:${c.orden_id}`,
					})),
					...(qrs.data.qrs as Omit<CasoQr, 'tipo'>[]).map((q) => ({ ...q, tipo: 'qr' as const, clave: `qr:${q.qr_id}` })),
					...pendientes.map((c) => ({ ...c, clave: `cobro:${c.orden_id}` })),
				];
				return { ok: true, numeros: numeros.data as unknown as Numeros, casos: todos.sort(ordenar) };
			} catch {
				console.error('admin: lectura falló');
				return { ok: false, codigo: null, error: SIN_LECTURA };
			}
		},
		/** Con la sesión de quien mira: nunca una URL firmada. */
		async bajar(bucket: 'qr-cobro' | 'revision-qr', ruta: string): Promise<Blob | null> {
			try {
				return (await cliente.storage.from(bucket).download(ruta)).data;
			} catch {
				return null;
			}
		},
		suscribir(alCambiar: () => void) {
			let cerrado = false;
			let canal: Canal | undefined;
			const abrir = () => {
				if (cerrado) return;
				canal = ['cobros', 'entregas', 'reclamos', 'reclamo_agregados', 'qr_vendedor'].reduce(
					(c, table) => c.on('postgres_changes', { event: '*', schema: 'public', table }, alCambiar),
					cliente.channel(`admin-pagos-${uuid()}`),
				);
				canal.subscribe((estado) => { if (estado === 'SUBSCRIBED') alCambiar(); });
			};
			// Autenticar antes de unirse: un canal anónimo no recibe filas protegidas.
			void cliente.realtime.setAuth().then(abrir, abrir);
			return () => { cerrado = true; if (canal) void cliente.removeChannel(canal); };
		},
	};
}
export type FuenteAdmin = ReturnType<typeof crearFuenteAdmin>;

export function adminDelNavegador(): FuenteAdmin | null {
	const cliente = createBrowserSupabaseClient();
	return cliente ? crearFuenteAdmin(cliente as unknown as ClienteAdmin) : null;
}
