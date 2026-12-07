"use server";

import type { NuevaContrasenaActionState } from "@/lib/auth/actions/recuperar-acceso-state";
import { buildAuthPath } from "@/lib/auth/build-auth-path";
import {
	METODOS_INGRESO_RECIENTE,
	sesionTieneAutenticacionReciente,
} from "@/lib/auth/codigo-reciente";
import { CONTRASENA_FILTRADA, contrasenaFiltrada } from "@/lib/auth/contrasena-filtrada";
import { marcarContrasenaActualizada } from "@/lib/auth/marcar-contrasena-actualizada";
import { isAllowedAuthRedirect, resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { nuevaContrasenaSchema } from "@/lib/validations/auth/nueva-contrasena";
import { CONTRASENA_NO_CUMPLE_REQUISITOS } from "@/lib/validations/auth/password";

const REVISAR_DATOS = "Revisá los datos marcados.";
const INGRESA_DE_NUEVO = "Por seguridad, ingresá de nuevo para cambiar tu contraseña.";

function texto(formData: FormData, campo: string) {
	const valor = formData.get(campo);
	return typeof valor === "string" ? valor : "";
}

function error(
	message: string,
	fieldErrors: NuevaContrasenaActionState["fieldErrors"] = {},
	nextStepHref: string | null = null,
): NuevaContrasenaActionState {
	return { status: "error", message, fieldErrors, nextStepHref };
}

/**
 * Forced change (L3): accounts that signed in with a password that fails the
 * rule pick a new one here. Needs a password sign-in or SMS code from the last
 * 10 minutes; otherwise the user logs in again.
 */
export async function actualizarContrasena(
	_previousState: NuevaContrasenaActionState,
	formData: FormData,
): Promise<NuevaContrasenaActionState> {
	const redirect = texto(formData, "redirect");
	const redirectPermitido = isAllowedAuthRedirect(redirect) ? redirect : undefined;
	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return error("Cambiar la contraseña no está disponible en este entorno.");
	}

	const {
		data: { user },
	} = await supabase.auth.getUser();

	if (!user) {
		return error(INGRESA_DE_NUEVO, {}, buildAuthPath("/auth", redirectPermitido));
	}

	if (!(await sesionTieneAutenticacionReciente(supabase, METODOS_INGRESO_RECIENTE))) {
		// L4: same as the page, end the stale session (this device only) before
		// sending to /auth.
		const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });

		if (signOutError) {
			console.error("[actualizarContrasena] no se pudo cerrar la sesión vencida", {
				code: signOutError.code,
				message: signOutError.message,
			});
		}
		return error(INGRESA_DE_NUEVO, {}, buildAuthPath("/auth", redirectPermitido));
	}

	const parsed = nuevaContrasenaSchema.safeParse({
		password: texto(formData, "password"),
		confirmarPassword: texto(formData, "confirmarPassword"),
	});

	if (!parsed.success) {
		return error(REVISAR_DATOS, parsed.error.flatten().fieldErrors);
	}

	// S4: null (check unavailable) lets it through; it is already logged.
	if ((await contrasenaFiltrada(parsed.data.password)) === true) {
		return error(REVISAR_DATOS, { password: [CONTRASENA_FILTRADA] });
	}

	const { error: updateError } = await supabase.auth.updateUser({
		password: parsed.data.password,
	});

	// same_password: the current password equals a new one that meets the rule,
	// so the account is already compliant and only the flag is left to clear.
	if (updateError && updateError.code !== "same_password") {
		if (updateError.code === "weak_password") {
			return error(REVISAR_DATOS, { password: [CONTRASENA_NO_CUMPLE_REQUISITOS] });
		}

		return error("No pudimos cambiar tu contraseña en este momento. Intentá de nuevo en un rato.");
	}

	const marcado = await marcarContrasenaActualizada(user.id);

	if (!marcado.ok) {
		return error("Guardamos tu contraseña, pero no pudimos terminar. Intentá de nuevo.");
	}

	// Same profile check as the login: no usuarios row → completar-perfil.
	const { data: perfil, error: perfilError } = await supabase
		.schema("public")
		.from("usuarios")
		.select("id")
		.eq("id", user.id)
		.maybeSingle();

	return {
		status: "success",
		message: "Listo, actualizamos tu contraseña.",
		fieldErrors: {},
		nextStepHref:
			!perfilError && !perfil
				? buildAuthPath("/auth/completar-perfil", redirectPermitido)
				: resolveAuthRedirect(redirect),
	};
}
