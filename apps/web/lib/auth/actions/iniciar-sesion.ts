"use server";

import { z } from "zod";
import type { IniciarSesionActionState } from "@/lib/auth/actions/iniciar-sesion-state";
import { buildAuthPath } from "@/lib/auth/build-auth-path";
import { consultarTelefonoDeUsuario } from "@/lib/auth/consultar-telefono-de-usuario";
import { isAllowedAuthRedirect, resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
	nombreUsuarioSchema,
	normalizeNombreUsuario,
} from "@/lib/validations/auth/nombre-usuario";
import { cumpleReglasContrasena } from "@/lib/validations/auth/password";
import { normalizeBoliviaPhone } from "@/lib/validations/auth/phone";

// One message for bad format, unknown username and wrong password: the login
// must not reveal which usernames exist.
const INCORRECTOS = "Usuario o contraseña incorrectos.";
const NO_DISPONIBLE = "El inicio de sesión no está disponible en este entorno.";
const FALLA_TEMPORAL =
	"No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato.";

const iniciarSesionSchema = z.object({
	usuario: nombreUsuarioSchema,
	password: z.string().min(1),
});

function texto(formData: FormData, campo: string) {
	const valor = formData.get(campo);
	return typeof valor === "string" ? valor : "";
}

export async function iniciarSesion(
	_previousState: IniciarSesionActionState,
	formData: FormData,
): Promise<IniciarSesionActionState> {
	const redirect = texto(formData, "redirect");
	const usuario = normalizeNombreUsuario(texto(formData, "usuario"));
	const error = (message: string): IniciarSesionActionState => ({
		status: "error",
		message,
		nextStepHref: null,
		usuario,
	});

	const parsed = iniciarSesionSchema.safeParse({
		usuario,
		password: texto(formData, "password"),
	});

	if (!parsed.success) {
		return error(INCORRECTOS);
	}

	const supabase = await createServerSupabaseClient();
	const admin = createAdminSupabaseClient();

	if (!supabase || !admin) {
		return error(NO_DISPONIBLE);
	}

	const busqueda = await consultarTelefonoDeUsuario(admin, parsed.data.usuario);

	if (!busqueda.ok) {
		return error(FALLA_TEMPORAL);
	}

	if (!busqueda.telefono) {
		return error(INCORRECTOS);
	}

	const phone = `+${busqueda.telefono}`;
	const { data, error: signInError } = await supabase.auth.signInWithPassword({
		phone,
		password: parsed.data.password,
	});
	const redirectPermitido = isAllowedAuthRedirect(redirect) ? redirect : undefined;

	if (signInError) {
		// GoTrue only reports phone_not_confirmed after the password matched.
		if (signInError.code === "phone_not_confirmed") {
			const { error: resendError } = await supabase.auth.resend({ type: "sms", phone });

			if (resendError && resendError.code !== "over_sms_send_rate_limit") {
				return error(
					"Tu celular todavía no está verificado y no pudimos enviarte el código. Intentá de nuevo en un rato.",
				);
			}

			const local = normalizeBoliviaPhone(busqueda.telefono);
			const params = new URLSearchParams({ phone: local, modo: "registro" });
			if (redirectPermitido) {
				params.set("redirect", redirectPermitido);
			}

			return {
				status: "success",
				message: `Tu celular todavía no está verificado. Te enviamos un código al +591 ${local}.`,
				nextStepHref: `/auth/verificar?${params.toString()}`,
				usuario,
			};
		}

		const credencialesInvalidas =
			signInError.code === "invalid_credentials" ||
			/invalid login credentials/i.test(signInError.message);
		return error(credencialesInvalidas ? INCORRECTOS : FALLA_TEMPORAL);
	}

	const user = data.user;

	if (!user) {
		return error(FALLA_TEMPORAL);
	}

	// Same profile check as verifyPhoneOtp: no usuarios row → completar-perfil.
	const { data: profile, error: profileError } = await supabase
		.from("usuarios")
		.select("id")
		.eq("id", user.id)
		.maybeSingle();

	if (profileError) {
		return error(
			"Ingresaste bien, pero no pudimos revisar si tu perfil ya existe. Intentá otra vez en un rato.",
		);
	}

	// L3 forced change: the password matched but predates the current rule.
	// Only the server knows the plaintext now, so the flag is set here.
	if (!cumpleReglasContrasena(parsed.data.password)) {
		if (profile) {
			const { error: flagError } = await admin
				.from("usuarios")
				.update({ debe_cambiar_contrasena: true })
				.eq("id", user.id);

			// Not fatal: the user is still sent to change it right now.
			if (flagError) {
				console.error("[iniciarSesion] no se pudo marcar debe_cambiar_contrasena");
			}
		}

		return {
			status: "success",
			message: "Listo, ingresaste. Por seguridad, actualizá tu contraseña.",
			nextStepHref: buildAuthPath("/auth/actualizar-contrasena", redirectPermitido),
			usuario,
		};
	}

	if (!profile) {
		return {
			status: "success",
			message: "Listo, ingresaste. Falta un paso breve para dejar tu cuenta lista.",
			nextStepHref: buildAuthPath("/auth/completar-perfil", redirectPermitido),
			usuario,
		};
	}

	return {
		status: "success",
		message: "Listo, ingresaste.",
		nextStepHref: resolveAuthRedirect(redirect),
		usuario,
	};
}
