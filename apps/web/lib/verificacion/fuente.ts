import { crearFuenteCobros, type Bucket, type ClienteCobros, type Fallo } from '@/lib/cobros/fuente';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { interpretarVerificacion, type Verificacion } from './estado';

const SIN_RESPUESTA = 'No pudimos completar la acción. Revisá tu conexión y volvé a intentar.';

export function crearFuenteVerificacion(cliente: ClienteCobros) {
	const cobros = crearFuenteCobros(cliente);

	// Nunca se registra la respuesta: puede traer rutas o datos personales.
	async function rpc(funcion: string, args?: Record<string, unknown>): Promise<{ ok: true; data: unknown } | Fallo> {
		try {
			const { data, error } = await cliente.rpc(funcion, args);
			const r = data as { ok?: unknown; codigo?: unknown; error?: unknown } | null;
			if (!error && r?.ok === true) return { ok: true, data };
			if (!error && typeof r?.codigo === 'string' && typeof r.error === 'string') {
				return { ok: false, codigo: r.codigo, error: r.error };
			}
		} catch {
			// Sin red: se trata igual que una respuesta vacía.
		}
		console.error(`verificacion: ${funcion} falló`);
		return { ok: false, codigo: null, error: SIN_RESPUESTA };
	}
	const hecho = async (funcion: string, args?: Record<string, unknown>): Promise<{ ok: true } | Fallo> => {
		const r = await rpc(funcion, args);
		return r.ok ? { ok: true } : r;
	};

	return {
		async leer(): Promise<{ ok: true; datos: Verificacion } | Fallo> {
			const r = await rpc('mi_verificacion');
			if (!r.ok) return r;
			const datos = interpretarVerificacion(r.data);
			return datos ? { ok: true, datos } : { ok: false, codigo: null, error: SIN_RESPUESTA };
		},
		// Misma ruta y mismos errores que las fotos de cobros; solo cambia el bucket.
		subirFoto: (usuarioId: string, jpg: Blob) => cobros.subirImagen('verificaciones' as Bucket, usuarioId, jpg),
		enviar: ([anverso, reverso, selfie]: string[]) =>
			hecho('enviar_verificacion', { p_anverso: anverso, p_reverso: reverso, p_selfie: selfie }),
		cancelar: () => hecho('cancelar_verificacion'),
	};
}

export function fuenteVerificacion() {
	const cliente = createBrowserSupabaseClient();
	return cliente ? crearFuenteVerificacion(cliente as unknown as ClienteCobros) : null;
}
