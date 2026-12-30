"use server";

import { revisarAlta, rutaAlta } from "@/lib/auth/alta";
import { guardarCookieAlta } from "@/lib/supabase/alta";
import { createPendingSupabaseClient } from "@/lib/supabase/pending";
import type { VerifyOtpActionState } from "@/lib/types/auth";
import { verifyOtpSchema } from "@/lib/validations/auth/verification";
import {
	normalizeBoliviaPhone,
	toBoliviaE164,
} from "@/lib/validations/auth/phone";

export async function verifyPhoneOtp(
	_previousState: VerifyOtpActionState,
	formData: FormData,
): Promise<VerifyOtpActionState> {
	const redirect = formData.get("redirect");
	// registro: confirms a phone+password signup (same verifyOtp type 'sms').
	const esRegistro = formData.get("modo") === "registro";
	const parsedInput = verifyOtpSchema.safeParse({
		phone:
			typeof formData.get("phone") === "string"
				? normalizeBoliviaPhone(String(formData.get("phone")))
				: "",
		code:
			typeof formData.get("code") === "string"
				? String(formData.get("code")).trim()
				: "",
	});

	if (!parsedInput.success) {
		return {
			status: "error",
			message: "Revisa el código y vuelve a intentarlo.",
			fieldErrors: parsedInput.error.flatten().fieldErrors,
			redirectTo: null,
			requiresProfileCompletion: false,
		};
	}

	const pendiente = await createPendingSupabaseClient();

	if (!pendiente) {
		return {
			status: "error",
			message:
				"La verificación OTP ya está diseñada, pero este entorno todavía no tiene Supabase conectado.",
			fieldErrors: {},
			redirectTo: null,
			requiresProfileCompletion: false,
		};
	}

	const supabase = pendiente.client;
	const { data, error: otpError } = await supabase.auth.verifyOtp({
		phone: toBoliviaE164(parsedInput.data.phone),
		token: parsedInput.data.code,
		type: "sms",
	});

	if (otpError || !data.session) {
		return {
			status: "error",
			message: esRegistro
				? "Ese código no coincide o ya venció. Revisalo e intentá de nuevo."
				: "Ese código no coincide. Revísalo o pide uno nuevo cuando se habilite el reenvío.",
			fieldErrors: {},
			redirectTo: null,
			requiresProfileCompletion: false,
		};
	}

	const token = data.session.access_token;
	const alta = await revisarAlta(supabase.auth, token, parsedInput.data.phone);
	if (alta.estado !== 'ok') {
		const cierre = await supabase.auth.signOut({ scope: 'local' });
		if (cierre.error) console.error('No se pudo cerrar la sesión SMS restringida.');
		return {
			status: "error",
			message: alta.estado === 'suspendida' ? "Tu cuenta está suspendida."
				: alta.estado === 'error' ? "Validamos el código, pero no pudimos revisar tu cuenta. Intentá otra vez en un rato."
				: "Si ya tenés usuario, ingresá con tu usuario y contraseña. Si no, pedí un código nuevo.",
			fieldErrors: {},
			redirectTo: null,
			requiresProfileCompletion: false,
		};
	}

	await guardarCookieAlta(token);
	if (alta.datosPendientes) {
		return {
			status: "success",
			message: esRegistro
				? "Celular verificado. Falta un paso breve para dejar tu cuenta lista."
				: "Código confirmado. Falta un paso breve para dejar tu cuenta lista.",
			fieldErrors: {},
			redirectTo: rutaAlta("/auth/completar-perfil", redirect),
			requiresProfileCompletion: true,
		};
	}

	return {
		status: "success",
		message: "Código confirmado. Ahora elegí tu usuario y contraseña.",
		fieldErrors: {},
		redirectTo: rutaAlta("/auth/crear-acceso", redirect),
		requiresProfileCompletion: false,
	};
}
