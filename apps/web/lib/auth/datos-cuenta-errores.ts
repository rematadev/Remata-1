import {
	APELLIDO_FORMATO_MENSAJE,
	CIUDAD_INVALIDA_MENSAJE,
	EMAIL_INVALIDO_MENSAJE,
	NOMBRE_FORMATO_MENSAJE,
	ZONA_LARGA_MENSAJE,
} from "@/lib/validations/auth/profile";

export const EMAIL_OCUPADO_MENSAJE = "Ese email ya está en uso.";
export const REVISAR_DATOS_MENSAJE = "Revisá los datos marcados.";

export type DatosCuentaFieldErrors = {
	nombre?: string[];
	apellido?: string[];
	email?: string[];
	ciudad?: string[];
	zona?: string[];
	mostrarTelefono?: string[];
};

type Regla = {
	/** Spanish message raised by complete_vendedor_onboarding. */
	mensajeRpc: string;
	/** Constraint named by a raw error from a direct write to usuarios. */
	restriccion: string;
	campo: keyof DatosCuentaFieldErrors;
	mensajeCampo: string;
};

const REGLAS: Regla[] = [
	{ mensajeRpc: EMAIL_OCUPADO_MENSAJE, restriccion: "usuarios_email_key", campo: "email", mensajeCampo: EMAIL_OCUPADO_MENSAJE },
	{ mensajeRpc: "Revisá tu nombre.", restriccion: "usuarios_nombre_chk", campo: "nombre", mensajeCampo: NOMBRE_FORMATO_MENSAJE },
	{ mensajeRpc: "Revisá tu apellido.", restriccion: "usuarios_apellido_chk", campo: "apellido", mensajeCampo: APELLIDO_FORMATO_MENSAJE },
	{ mensajeRpc: EMAIL_INVALIDO_MENSAJE, restriccion: "usuarios_email_chk", campo: "email", mensajeCampo: EMAIL_INVALIDO_MENSAJE },
	{ mensajeRpc: CIUDAD_INVALIDA_MENSAJE, restriccion: "usuarios_ciudad_chk", campo: "ciudad", mensajeCampo: CIUDAD_INVALIDA_MENSAJE },
	{ mensajeRpc: ZONA_LARGA_MENSAJE, restriccion: "usuarios_zona_chk", campo: "zona", mensajeCampo: ZONA_LARGA_MENSAJE },
];

/**
 * Field error for a database error about the account data, or null when the
 * error is about something else. Covers the onboarding RPC messages and the
 * raw constraint errors of a direct usuarios write (own-row RLS).
 */
export function mapearErrorDatosCuenta(message: string | undefined): DatosCuentaFieldErrors | null {
	if (!message) {
		return null;
	}

	const regla = REGLAS.find(
		(candidata) => message === candidata.mensajeRpc || message.includes(`"${candidata.restriccion}"`),
	);

	return regla ? { [regla.campo]: [regla.mensajeCampo] } : null;
}
