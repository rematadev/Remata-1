import { uuid } from '@/lib/lives/carga-rapida/foto';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

/** Fotos privadas de una orden (reclamo y versión, y entregas anteriores) y las acciones que las usan. */
export const BUCKET_EVIDENCIA = 'evidencia-ordenes';
export type Fallo = { ok: false; codigo: string | null; error: string };
export type Hecho = { ok: true; data: Record<string, unknown> } | Fallo;
export type AccionOrden = 'confirmar_recepcion' | 'abrir_reclamo' | 'agregar_info_reclamo' | 'responder_reclamo'
	| 'republicar_devuelto';
export type Cambio = { tabla: string; filtro: string };

type Canal = {
	on(tipo: 'postgres_changes', filtro: { event: '*'; schema: 'public'; table: string; filter: string }, fn: () => void): Canal;
	subscribe(fn: (estado: string) => void): unknown;
};
/** Lo que se usa del cliente: estas funciones todavía no están en los tipos generados. */
export type ClienteEvidencia = {
	rpc(funcion: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
	storage: {
		from(bucket: string): {
			upload(ruta: string, archivo: Blob, opciones: { contentType: string }): Promise<{ error: { message: string } | null }>;
			download(ruta: string): Promise<{ data: Blob | null; error: unknown }>;
		};
	};
	channel(nombre: string): Canal;
	removeChannel(canal: Canal): unknown;
	realtime: { setAuth(): Promise<void> };
};

const SIN_RESPUESTA = 'No pudimos completar la acción. Revisá tu conexión y volvé a intentar.';
const SIN_SUBIR = 'No pudimos subir la foto. Revisá tu conexión y volvé a intentar.';
const DE_LA_BASE = ['Llegaste al límite de fotos de esta orden.', 'No podés subir esta foto.'];

export function crearFuenteEvidencia(cliente: ClienteEvidencia) {
	return {
		// Nunca se registra la respuesta: puede traer textos o rutas de un reclamo.
		async accion(funcion: AccionOrden, args: Record<string, unknown>): Promise<Hecho> {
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
			console.error(`evidencia: ${funcion} falló`);
			return { ok: false, codigo: null, error: SIN_RESPUESTA };
		},
		async subir(usuarioId: string, ordenId: string, jpg: Blob): Promise<{ ok: true; ruta: string } | Fallo> {
			const ruta = `${usuarioId}/${ordenId}/${uuid()}.jpg`;
			try {
				const { error } = await cliente.storage.from(BUCKET_EVIDENCIA).upload(ruta, jpg, { contentType: 'image/jpeg' });
				if (!error) return { ok: true, ruta };
				return { ok: false, codigo: null, error: DE_LA_BASE.find((t) => error.message.includes(t)) ?? SIN_SUBIR };
			} catch {
				return { ok: false, codigo: null, error: SIN_SUBIR };
			}
		},
		/** Con la sesión de quien mira: nunca una URL firmada, que cualquiera podría abrir. */
		async bajar(ruta: string, bucket = BUCKET_EVIDENCIA): Promise<Blob | null> {
			try {
				return (await cliente.storage.from(bucket).download(ruta)).data;
			} catch {
				return null;
			}
		},
		suscribir(cambios: Cambio[], alCambiar: () => void) {
			let cerrado = false;
			let canal: Canal | undefined;
			const abrir = () => {
				if (cerrado) return;
				canal = cambios.reduce(
					(c, { tabla, filtro }) => c.on('postgres_changes', { event: '*', schema: 'public', table: tabla, filter: filtro }, alCambiar),
					cliente.channel(`orden-${uuid()}`),
				);
				canal.subscribe((estado) => { if (estado === 'SUBSCRIBED') alCambiar(); });
			};
			// Autenticar antes de unirse: un canal anónimo no recibe filas protegidas.
			void cliente.realtime.setAuth().then(abrir, abrir);
			return () => { cerrado = true; if (canal) void cliente.removeChannel(canal); };
		},
	};
}
export type FuenteEvidencia = ReturnType<typeof crearFuenteEvidencia>;

export function evidenciaDelNavegador(): FuenteEvidencia | null {
	const cliente = createBrowserSupabaseClient();
	return cliente ? crearFuenteEvidencia(cliente as unknown as ClienteEvidencia) : null;
}
