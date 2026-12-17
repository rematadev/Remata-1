"use server";

import { comprobarCuentaParaCredenciales } from '../comprobar-cuenta-para-credenciales';
import { buildAuthPath } from "@/lib/auth/build-auth-path";
import { resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { VerifyOtpActionState } from "@/lib/types/auth";
import { verifyOtpSchema } from "@/lib/validations/auth/verification";
import {
	fromBoliviaE164,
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
	const safeRedirectTarget = resolveAuthRedirect(
		typeof redirect === "string" ? redirect : null,
	);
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

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return {
			status: "error",
			message:
				"La verificación OTP ya está diseñada, pero este entorno todavía no tiene Supabase conectado.",
			fieldErrors: {},
			redirectTo: null,
			requiresProfileCompletion: false,
		};
	}

	const { error: otpError } = await supabase.auth.verifyOtp({
		phone: toBoliviaE164(parsedInput.data.phone),
		token: parsedInput.data.code,
		type: "sms",
	});

	if (otpError) {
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

  const bloqueo = await comprobarCuentaParaCredenciales(supabase);
  if (bloqueo) {
    const cierre = await supabase.auth.signOut({scope:'local'});
    if (cierre.error) console.error('No se pudo cerrar la sesión SMS restringida.');
    return {status:'error',message:bloqueo,fieldErrors:{},redirectTo:null,requiresProfileCompletion:false};
  }

	const {
		data: { user },
		error: userError,
	} = await supabase.auth.getUser();

	if (userError || !user) {
		return {
			status: "error",
			message:
				"Validamos el código, pero no pudimos abrir tu sesión. Inténtalo otra vez.",
			fieldErrors: {},
			redirectTo: null,
			requiresProfileCompletion: false,
		};
	}

	const { data: profile, error: profileError } = await supabase
		.schema("public")
		.from("usuarios")
		.select("id, nombre_usuario")
		.eq("id", user.id)
		.maybeSingle();

	if (profileError) {
		return {
			status: "error",
			message:
				"Ingresaste bien, pero no pudimos revisar si tu perfil ya existe. Inténtalo otra vez en un rato.",
			fieldErrors: {},
			redirectTo: null,
			requiresProfileCompletion: false,
		};
	}

	if (!profile) {
		return {
			status: "success",
			message: esRegistro
				? "Celular verificado. Falta un paso breve para dejar tu cuenta lista."
				: "Código confirmado. Falta un paso breve para dejar tu cuenta lista.",
			fieldErrors: {},
			redirectTo: buildAuthPath(
				"/auth/completar-perfil",
				typeof redirect === "string" ? redirect : undefined,
			),
			requiresProfileCompletion: true,
		};
	}

	// Account from before usernames (S4): it chooses usuario + contraseña now.
	if (!esRegistro && !profile.nombre_usuario) {
		return {
			status: "success",
			message: "Código confirmado. Ahora elegí tu usuario y contraseña.",
			fieldErrors: {},
			redirectTo: buildAuthPath(
				"/auth/crear-acceso",
				typeof redirect === "string" && redirect ? redirect : undefined,
			),
			requiresProfileCompletion: false,
		};
	}

	const verifiedPhone = fromBoliviaE164(user.phone);
	const successMessage = verifiedPhone
		? `Listo, ingresaste con el ${verifiedPhone}.`
		: "Listo, tu ingreso quedó confirmado.";

	return {
		status: "success",
		message: successMessage,
		fieldErrors: {},
		redirectTo: safeRedirectTarget,
		requiresProfileCompletion: false,
	};
}
