"use server";

import type { NuevaContrasenaActionState } from "@/lib/auth/actions/recuperar-acceso-state";
import { sesionTieneCodigoReciente } from "@/lib/auth/codigo-reciente";
import { CONTRASENA_FILTRADA, contrasenaFiltrada } from "@/lib/auth/contrasena-filtrada";
import { marcarContrasenaActualizada } from "@/lib/auth/marcar-contrasena-actualizada";
import { resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createRecoveryClient, publicarRecuperacion } from "@/lib/supabase/recovery";
import { nuevaContrasenaSchema } from "@/lib/validations/auth/nueva-contrasena";
import { CONTRASENA_NO_CUMPLE_REQUISITOS } from "@/lib/validations/auth/password";

const REVISAR_DATOS = "Revisá los datos marcados.";
const MISMA_CONTRASENA = "La contraseña nueva tiene que ser distinta a la anterior.";

function texto(formData: FormData, campo: string) {
	const valor = formData.get(campo);
	return typeof valor === "string" ? valor : "";
}

function error(
	message: string,
	fieldErrors: NuevaContrasenaActionState["fieldErrors"] = {},
): NuevaContrasenaActionState {
	return { status: "error", message, fieldErrors, nextStepHref: null };
}

export async function establecerNuevaContrasena(
	_previousState: NuevaContrasenaActionState,
	formData: FormData,
): Promise<NuevaContrasenaActionState> {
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

	const supabase = await createRecoveryClient();

	if (!supabase) {
		return error("La recuperación de contraseña no está disponible en este entorno.");
	}

	const {
		data: { user },
	} = await supabase.auth.getUser();

	if (!user) {
		return error("Tu sesión venció. Pedí un código nuevo para cambiar tu contraseña.");
	}

	// Any signed-in session is not enough: it must come from an SMS code
	// verified in the last 10 minutes (signed amr claim).
	if (!(await sesionTieneCodigoReciente(supabase))) {
		return error("Por seguridad, pedí un código nuevo para cambiar tu contraseña.");
	}

	const { error: updateError } = await supabase.auth.updateUser({
		password: parsed.data.password,
	});

	if (updateError) {
		if (updateError.code === "same_password") {
			return error(MISMA_CONTRASENA, { password: [MISMA_CONTRASENA] });
		}

		if (updateError.code === "weak_password") {
			return error(REVISAR_DATOS, { password: [CONTRASENA_NO_CUMPLE_REQUISITOS] });
		}

		return error("No pudimos cambiar tu contraseña en este momento. Intentá de nuevo en un rato.");
	}

	// The new password meets the rule: clear a pending forced change. Not fatal:
	// if it fails, the middleware sends the user to /auth/actualizar-contrasena.
	const marcado = await marcarContrasenaActualizada(user.id);

	if (!marcado.ok) {
		console.error("[establecerNuevaContrasena] marcar_contrasena_actualizada falló");
	}

	const sesionAbierta = await publicarRecuperacion(supabase, user.id);
	return {
		status: "success",
		message: sesionAbierta ? "Listo, actualizamos tu contraseña." : "Actualizamos tu contraseña. Volvé a ingresar.",
		fieldErrors: {},
		nextStepHref: sesionAbierta ? resolveAuthRedirect(texto(formData, "redirect")) : "/auth",
	};
}
