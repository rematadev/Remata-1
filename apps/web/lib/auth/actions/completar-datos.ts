"use server";

import type { CompletarDatosActionState } from "@/lib/auth/actions/completar-datos-state";
import { guardarDatosCuenta } from "@/lib/auth/actions/guardar-datos-cuenta";
import { buildAuthPath } from "@/lib/auth/build-auth-path";
import { REVISAR_DATOS_MENSAJE } from "@/lib/auth/datos-cuenta-errores";
import { resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";

function error(
	message: string,
	fieldErrors: CompletarDatosActionState["fieldErrors"] = {},
	redirectTo: string | null = null,
): CompletarDatosActionState {
	return { status: "error", message, fieldErrors, redirectTo };
}

/**
 * Existing accounts (S7) fill in nombre, apellido and email (plus the
 * optional ciudad, zona and phone visibility) on their own usuarios row.
 */
export async function completarDatos(
	_previousState: CompletarDatosActionState,
	formData: FormData,
): Promise<CompletarDatosActionState> {
	const redirectValue = formData.get("redirect");
	const redirect = typeof redirectValue === "string" && redirectValue ? redirectValue : undefined;
	const resultado = await guardarDatosCuenta(formData);

	switch (resultado.tipo) {
		case "invalido":
			return error(REVISAR_DATOS_MENSAJE, resultado.fieldErrors);
		case "sin-entorno":
			return error("Guardar tus datos no está disponible en este entorno.");
		case "sin-sesion":
			return error("Tu sesión ya no está activa. Volvé a entrar.");
		case "error-db":
			return resultado.fieldErrors
				? error(REVISAR_DATOS_MENSAJE, resultado.fieldErrors)
				: error("No pudimos guardar tus datos. Intentá de nuevo en un rato.");
		case "sin-perfil":
			return error(
				"Primero completá tu perfil.",
				{},
				buildAuthPath("/auth/completar-perfil", redirect),
			);
		case "ok":
			return {
				status: "success",
				message: "Listo, tus datos quedaron guardados.",
				fieldErrors: {},
				redirectTo: resolveAuthRedirect(redirect),
			};
	}
}
