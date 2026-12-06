"use server";

import { revalidatePath } from "next/cache";
import type { ActualizarDatosCuentaActionState } from "@/lib/auth/actions/actualizar-datos-cuenta-state";
import { guardarDatosCuenta } from "@/lib/auth/actions/guardar-datos-cuenta";
import { REVISAR_DATOS_MENSAJE } from "@/lib/auth/datos-cuenta-errores";

function error(
	message: string,
	fieldErrors: ActualizarDatosCuentaActionState["fieldErrors"] = {},
): ActualizarDatosCuentaActionState {
	return { status: "error", message, fieldErrors };
}

/**
 * /perfil "Mis datos" (S2, S6): the user edits nombre, apellido, email,
 * ciudad, zona and whether their phone is public on their own usuarios row.
 */
export async function actualizarDatosCuenta(
	_previousState: ActualizarDatosCuentaActionState,
	formData: FormData,
): Promise<ActualizarDatosCuentaActionState> {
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
			return error("Primero completá tu perfil.");
		case "ok": {
			revalidatePath("/perfil");

			// The public store shows the name, phone and location: refresh it too.
			const { data: tienda } = await resultado.supabase
				.schema("public")
				.from("tiendas")
				.select("slug")
				.eq("usuario_id", resultado.userId)
				.maybeSingle();

			if (tienda?.slug) {
				revalidatePath(`/tiendas/${tienda.slug}`);
			}

			return { status: "success", message: "Tus datos quedaron guardados.", fieldErrors: {} };
		}
	}
}
