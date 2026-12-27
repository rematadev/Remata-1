import { createBrowserSupabaseClient } from '@/lib/supabase/client';

export type Respuesta =
	| { ok: true; data: Record<string, unknown> }
	| { ok: false; codigo: string | null; mensaje: string };

export const SIN_RESPUESTA = 'No pudimos completar la acción. Revisá tu conexión y volvé a intentar.';

export type FuncionEntrega = 'guardar_envios' | 'informar_costo_envio' | 'informar_envio_pedido' | 'informar_envio_fallido'
	| 'marcar_entregado' | 'cambiar_horario' | 'horarios_disponibles'
	| 'elegir_horario' | 'aprobar_envio' | 'confirmar_recepcion' | 'informar_no_llego';

export async function llamar(funcion: FuncionEntrega, args: Record<string, unknown>): Promise<Respuesta> {
	const cliente = createBrowserSupabaseClient();
	if (!cliente) return { ok: false, codigo: null, mensaje: 'Esta función no está disponible en este entorno.' };
	try {
		// Estas funciones todavía no están en los tipos generados.
		const { data, error } = await (cliente as unknown as {
			rpc(f: string, a: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
		}).rpc(funcion, args);
		if (!error && data && typeof data === 'object') {
			const r = data as Record<string, unknown>;
			if (r.ok === true) return { ok: true, data: r };
			const mensaje = [r.mensaje, r.error].find((t): t is string => typeof t === 'string');
			return { ok: false, codigo: typeof r.codigo === 'string' ? r.codigo : null, mensaje: mensaje ?? SIN_RESPUESTA };
		}
	} catch {
		// Sin red: se trata igual que una respuesta vacía.
	}
	// Nunca se registran los argumentos: pueden traer direcciones.
	console.error(`entrega: ${funcion} falló`);
	return { ok: false, codigo: null, mensaje: SIN_RESPUESTA };
}
