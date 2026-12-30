import type { Fallo, Hecho } from '@/lib/admin/pagos';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

export type Verificacion = {
	id: string;
	usuario_id: string;
	nombre: string;
	apellido: string;
	usuario: string | null;
	enviado_en: string;
	decidido_en: string | null;
	es_propia: boolean;
};
export type FotoTipo = 'anverso' | 'reverso' | 'selfie';
export type Listas = { ok: true; pendientes: Verificacion[]; verificadas: Verificacion[] } | Fallo;
export type AccionVerificacion =
	| 'abrir_foto_verificacion' | 'aprobar_verificacion' | 'rechazar_verificacion' | 'quitar_verificacion';
/** Lo máximo que devuelve cada lista. */
export const TOPE_LISTA = 200;

type Respuesta = { data: unknown; error: unknown };
/** Lo que se usa del cliente: estas funciones todavía no están en los tipos generados. */
type ClienteVerificaciones = {
	rpc(funcion: string, args?: Record<string, unknown>): PromiseLike<Respuesta>;
	storage: { from(bucket: string): { download(ruta: string): Promise<{ data: Blob | null; error: unknown }> } };
};

const SIN_RESPUESTA = 'No pudimos completar la acción. Revisá tu conexión y volvé a intentar.';

export function crearFuenteVerificaciones(cliente: ClienteVerificaciones) {
	// Nunca se registran argumentos ni respuestas: llevan el carnet y las rutas de las fotos.
	async function llamar(funcion: string, args: Record<string, unknown>): Promise<Hecho> {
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

	return {
		accion: (funcion: AccionVerificacion, args: Record<string, unknown>) => llamar(funcion, args),
		async leer(): Promise<Listas> {
			const [pendientes, verificadas] = await Promise.all(
				['en_revision', 'verificada'].map((p_estado) => llamar('verificaciones_admin', { p_estado })),
			);
			if (!pendientes!.ok) return pendientes!;
			if (!verificadas!.ok) return verificadas!;
			return {
				ok: true,
				pendientes: pendientes!.data.verificaciones as Verificacion[],
				verificadas: verificadas!.data.verificaciones as Verificacion[],
			};
		},
		/** Con la sesión de quien mira: una URL firmada podría durar más que el permiso. */
		async bajar(ruta: string): Promise<Blob | null> {
			try {
				return (await cliente.storage.from('verificaciones').download(ruta)).data;
			} catch {
				return null;
			}
		},
	};
}

export function verificacionesDelNavegador() {
	const cliente = createBrowserSupabaseClient();
	return cliente ? crearFuenteVerificaciones(cliente as unknown as ClienteVerificaciones) : null;
}
