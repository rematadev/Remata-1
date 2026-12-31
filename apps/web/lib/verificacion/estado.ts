export type EstadoVerificacion = 'sin_pedir' | 'en_revision' | 'verificada' | 'rechazada' | 'quitada' | 'cancelada';
export type Traba = 'CUENTA_RESTRINGIDA' | 'SIN_CELULAR' | 'FALTAN_DATOS' | 'DEMASIADOS_ENVIOS';
export type Verificacion = {
	estado: EstadoVerificacion;
	motivo: string | null;
	enviado_en: string | null;
	puede_enviar: boolean;
	por_que_no: Traba | null;
};

const ESTADOS: readonly string[] = ['sin_pedir', 'en_revision', 'verificada', 'rechazada', 'quitada', 'cancelada'];

/** La respuesta de `mi_verificacion()`, o null si no se reconoce. */
export function interpretarVerificacion(data: unknown): Verificacion | null {
	const r = data as (Verificacion & { ok?: unknown }) | null;
	if (!r || r.ok !== true || !ESTADOS.includes(r.estado)) return null;
	return {
		estado: r.estado,
		motivo: r.motivo,
		enviado_en: r.enviado_en,
		puede_enviar: r.puede_enviar === true,
		por_que_no: r.por_que_no,
	};
}
