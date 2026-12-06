"use server";

import type { SolicitarRecuperacionActionState } from "@/lib/auth/actions/recuperar-acceso-state";
import { consultarTelefonoDeUsuario } from "@/lib/auth/consultar-telefono-de-usuario";
import { isAllowedAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
	nombreUsuarioSchema,
	normalizeNombreUsuario,
} from "@/lib/validations/auth/nombre-usuario";

// Same answer whether or not the username exists: recovery must not reveal accounts.
const ENVIADO = "Si el usuario existe, te enviamos un código al celular registrado.";

function texto(formData: FormData, campo: string) {
	const valor = formData.get(campo);
	return typeof valor === "string" ? valor : "";
}

export async function solicitarRecuperacion(
	_previousState: SolicitarRecuperacionActionState,
	formData: FormData,
): Promise<SolicitarRecuperacionActionState> {
	const redirect = texto(formData, "redirect");
	const usuario = normalizeNombreUsuario(texto(formData, "usuario"));
	const error = (message: string): SolicitarRecuperacionActionState => ({
		status: "error",
		message,
		nextStepHref: null,
		usuario,
	});

	if (!usuario) {
		return error("Ingresá tu usuario.");
	}

	const params = new URLSearchParams({ usuario });
	if (isAllowedAuthRedirect(redirect)) {
		params.set("redirect", redirect);
	}
	const enviado: SolicitarRecuperacionActionState = {
		status: "success",
		message: ENVIADO,
		nextStepHref: `/auth/recuperar/codigo?${params.toString()}`,
		usuario,
	};

	const parsed = nombreUsuarioSchema.safeParse(usuario);

	if (!parsed.success) {
		return enviado;
	}

	const supabase = await createServerSupabaseClient();
	const admin = createAdminSupabaseClient();

	if (!supabase || !admin) {
		return error("La recuperación de contraseña no está disponible en este entorno.");
	}

	const busqueda = await consultarTelefonoDeUsuario(admin, parsed.data);

	if (!busqueda.ok) {
		return error("No pudimos enviar el código en este momento. Intentá de nuevo en un rato.");
	}

	if (!busqueda.telefono) {
		return enviado;
	}

	const { error: otpError } = await supabase.auth.signInWithOtp({
		phone: `+${busqueda.telefono}`,
		options: { shouldCreateUser: false },
	});

	if (otpError) {
		// Deliberately not surfaced: a send-specific error (rate limit, provider)
		// would only happen for existing usernames and reveal them.
		console.error("solicitarRecuperacion: signInWithOtp falló", otpError.code ?? otpError.message);
	}

	return enviado;
}
