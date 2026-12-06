"use server";

import type { CompletarDatosActionState } from "@/lib/auth/actions/completar-datos-state";
import { buildAuthPath } from "@/lib/auth/build-auth-path";
import {
	mapearErrorDatosCuenta,
	REVISAR_DATOS_MENSAJE,
} from "@/lib/auth/datos-cuenta-errores";
import { resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
	datosCuentaDesdeFormData,
	datosCuentaSchema,
} from "@/lib/validations/auth/profile";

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
	const parsed = datosCuentaSchema.safeParse(datosCuentaDesdeFormData(formData));

	if (!parsed.success) {
		return error(REVISAR_DATOS_MENSAJE, parsed.error.flatten().fieldErrors);
	}

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return error("Guardar tus datos no está disponible en este entorno.");
	}

	const {
		data: { user },
	} = await supabase.auth.getUser();

	if (!user) {
		return error("Tu sesión ya no está activa. Volvé a entrar.");
	}

	const { data, error: updateError } = await supabase
		.schema("public")
		.from("usuarios")
		.update({
			nombre: parsed.data.nombre,
			apellido: parsed.data.apellido,
			email: parsed.data.email,
			ciudad: parsed.data.ciudad,
			zona: parsed.data.zona,
			mostrar_telefono: parsed.data.mostrarTelefono,
		})
		.eq("id", user.id)
		.select("id");

	if (updateError) {
		const fieldErrors = mapearErrorDatosCuenta(updateError.message);

		return fieldErrors
			? error(REVISAR_DATOS_MENSAJE, fieldErrors)
			: error("No pudimos guardar tus datos. Intentá de nuevo en un rato.");
	}

	// Own-row RLS: no row means the profile was never created.
	if (!data || data.length === 0) {
		return error(
			"Primero completá tu perfil.",
			{},
			buildAuthPath("/auth/completar-perfil", redirect),
		);
	}

	return {
		status: "success",
		message: "Listo, tus datos quedaron guardados.",
		fieldErrors: {},
		redirectTo: resolveAuthRedirect(redirect),
	};
}
