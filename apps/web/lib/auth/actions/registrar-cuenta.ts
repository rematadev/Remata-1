"use server";

import type { RegistroActionState } from "@/lib/auth/actions/registrar-cuenta-state";
import { LIMITE_DE_CODIGOS, MUCHOS_CODIGOS } from "@/lib/auth/codigos-sms";
import { consultarNombreUsuarioDisponible } from "@/lib/auth/consultar-nombre-usuario";
import { CONTRASENA_FILTRADA, contrasenaFiltrada } from "@/lib/auth/contrasena-filtrada";
import { isAllowedAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createPendingSupabaseClient } from "@/lib/supabase/pending";
import {
	normalizeBoliviaPhone,
	toBoliviaE164,
} from "@/lib/validations/auth/phone";
import { CONTRASENA_NO_CUMPLE_REQUISITOS } from "@/lib/validations/auth/password";
import { registroSchema } from "@/lib/validations/auth/registro";

const CELULAR_REGISTRADO =
	"Ese celular ya tiene una cuenta. Ingresá con tu usuario.";
const REVISAR_DATOS = "Revisá los datos marcados.";

function texto(formData: FormData, campo: string) {
	const valor = formData.get(campo);
	return typeof valor === "string" ? valor : "";
}

// GoTrue answers 422 user_already_exists for a confirmed phone; phone_exists
// appears on some versions. Pending (unconfirmed) signups get a new code instead.
function esCelularRegistrado(error: { code?: string; message: string }) {
	return (
		error.code === "user_already_exists" ||
		error.code === "phone_exists" ||
		/already registered/i.test(error.message)
	);
}

export async function registrarCuenta(
	_previousState: RegistroActionState,
	formData: FormData,
): Promise<RegistroActionState> {
	const redirect = texto(formData, "redirect");
	const parsed = registroSchema.safeParse({
		nombreUsuario: texto(formData, "nombreUsuario"),
		phone: normalizeBoliviaPhone(texto(formData, "phone")),
		password: texto(formData, "password"),
		confirmarPassword: texto(formData, "confirmarPassword"),
	});

	if (!parsed.success) {
		return {
			status: "error",
			message: REVISAR_DATOS,
			fieldErrors: parsed.error.flatten().fieldErrors,
			nextStepHref: null,
			values: {
				nombreUsuario: texto(formData, "nombreUsuario").trim().toLowerCase(),
				phone: normalizeBoliviaPhone(texto(formData, "phone")),
			},
		};
	}

	const { nombreUsuario, phone, password } = parsed.data;
	const values = { nombreUsuario, phone };

	// S4: null (check unavailable) lets it through; it is already logged.
	if ((await contrasenaFiltrada(password)) === true) {
		return {
			status: "error",
			message: REVISAR_DATOS,
			fieldErrors: { password: [CONTRASENA_FILTRADA] },
			nextStepHref: null,
			values,
		};
	}

	const supabase = (await createPendingSupabaseClient())?.client;

	if (!supabase) {
		return {
			status: "error",
			message: "Este entorno todavía no tiene Supabase conectado para crear cuentas.",
			fieldErrors: {},
			nextStepHref: null,
			values,
		};
	}

	// Re-check on the server: the live check in the form can be stale.
	const disponible = await consultarNombreUsuarioDisponible(supabase, nombreUsuario);

	if (disponible === null) {
		return {
			status: "error",
			message: "No pudimos revisar el usuario en este momento. Intentá de nuevo.",
			fieldErrors: {},
			nextStepHref: null,
			values,
		};
	}

	if (!disponible) {
		return {
			status: "error",
			message: REVISAR_DATOS,
			fieldErrors: { nombreUsuario: ["Ese usuario ya está en uso."] },
			nextStepHref: null,
			values,
		};
	}

	const { data, error } = await supabase.auth.signUp({
		phone: toBoliviaE164(phone),
		password,
		options: { data: { nombre_usuario: nombreUsuario } },
	});

	if (error) {
		if (esCelularRegistrado(error)) {
			return {
				status: "error",
				message: CELULAR_REGISTRADO,
				fieldErrors: { phone: [CELULAR_REGISTRADO] },
				nextStepHref: null,
				values,
			};
		}

		// Supabase `password_requirements` rejected it (the app rule should catch it first).
		if (error.code === "weak_password") {
			return {
				status: "error",
				message: REVISAR_DATOS,
				fieldErrors: { password: [CONTRASENA_NO_CUMPLE_REQUISITOS] },
				nextStepHref: null,
				values,
			};
		}

		return {
			status: "error",
			message:
				error.code === LIMITE_DE_CODIGOS
					? MUCHOS_CODIGOS
					: "No pudimos crear tu cuenta en este momento. Intentá de nuevo en un rato.",
			fieldErrors: {},
			nextStepHref: null,
			values,
		};
	}

	const redirectPermitido = isAllowedAuthRedirect(redirect) ? redirect : undefined;

	// Si Auth confirmó automáticamente, no publicar esa sesión: pedir el SMS igualmente.
	if (data.session) {
		const envio = await supabase.auth.signInWithOtp({
			phone: toBoliviaE164(phone), options: { shouldCreateUser: false },
		});
		if (envio.error) {
			return {
				status: "error",
				message: "No pudimos enviar el código. Pedí uno nuevo desde Crear acceso para una cuenta anterior.",
				fieldErrors: {}, nextStepHref: null, values,
			};
		}
	}

	const params = new URLSearchParams({ phone, modo: "registro" });
	if (redirectPermitido) {
		params.set("redirect", redirectPermitido);
	}

	return {
		status: "success",
		message: `Te enviamos un código al +591 ${phone} para verificar tu celular.`,
		fieldErrors: {},
		nextStepHref: `/auth/verificar?${params.toString()}`,
		values,
	};
}
