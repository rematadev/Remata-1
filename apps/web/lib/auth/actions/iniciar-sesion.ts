"use server";

import { z } from "zod";
import type { IniciarSesionActionState } from "@/lib/auth/actions/iniciar-sesion-state";
import { LIMITE_DE_CODIGOS, MUCHOS_CODIGOS } from "@/lib/auth/codigos-sms";
import { consultarTelefonoDeUsuario } from "@/lib/auth/consultar-telefono-de-usuario";
import {
	liberarIntentoLogin,
	limpiarIntentosLogin,
	reservarIntentoLogin,
} from "@/lib/auth/intentos-login";
import { cookies } from "next/headers";
import { finalizarIngreso, ficha, hashFicha, leerFicha, opciones, DESAFIO, EQUIPO, SUFIJO_EQUIPO_DIFERIDO } from "../login-sms";
import { isAllowedAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createPendingSupabaseClient } from "@/lib/supabase/pending";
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
// S3: same message whether or not the username exists.
const BLOQUEADO = "Demasiados intentos. Esperá 15 minutos e intentá de nuevo.";
// Invalid-format usernames are counted too; cap the stored key length.
const LARGO_MAXIMO_CLAVE_INTENTOS = 64;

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

	// S3 lockout key: the normalized username, also when it does not exist or
	// has an invalid format, so the lockout behaves the same for every name.
	// Every attempt is reserved (counted) before anything else, atomically in
	// the database; a successful login clears all the username's reservations,
	// and an attempt that must not count (correct password with an unconfirmed
	// phone, temporary failure) releases only its own reservation by id, so
	// concurrent failures are kept.
	const claveIntentos = usuario.slice(0, LARGO_MAXIMO_CLAVE_INTENTOS);

	if (!parsed.success) {
		const admin = claveIntentos ? createAdminSupabaseClient() : null;

		if (admin && (await reservarIntentoLogin(admin, claveIntentos)).bloqueado) {
			return error(BLOQUEADO);
		}

		return error(INCORRECTOS);
	}

	const pendiente = await createPendingSupabaseClient();
	const admin = createAdminSupabaseClient();

	if (!pendiente || !admin) {
		return error(NO_DISPONIBLE);
	}

	// Before the phone lookup and the password check: a blocked username gets
	// no answer about its password, even a correct one.
	const reserva = await reservarIntentoLogin(admin, claveIntentos);

	if (reserva.bloqueado) {
		return error(BLOQUEADO);
	}

	// Fail-open reservations have no id: nothing to release.
	const liberarReserva = async () => {
		if (reserva.id !== null) {
			await liberarIntentoLogin(admin, reserva.id);
		}
	};

	const busqueda = await consultarTelefonoDeUsuario(admin, parsed.data.usuario);

	if (!busqueda.ok) {
		await liberarReserva();
		return error(FALLA_TEMPORAL);
	}

	if (!busqueda.telefono) {
		return error(INCORRECTOS);
	}

	const supabase = pendiente.client;
	const phone = `+${busqueda.telefono}`;
	const { data, error: signInError } = await supabase.auth.signInWithPassword({
		phone,
		password: parsed.data.password,
	});
	const redirectPermitido = isAllowedAuthRedirect(redirect) ? redirect : undefined;

	if (signInError) {
		// GoTrue only reports phone_not_confirmed after the password matched.
		if (signInError.code === "phone_not_confirmed") {
			// Correct password: this attempt must not count towards the lockout.
			// Only this request's reservation: concurrent failures still count.
			await liberarReserva();
			const { error: resendError } = await supabase.auth.resend({ type: "sms", phone });

			// At the limit nothing was sent, but an earlier code may still be valid:
			// the next screen says so and lets the person type it.
			const limitado = resendError?.code === LIMITE_DE_CODIGOS;
			if (resendError && !limitado) {
				return error(
					"Tu celular todavía no está verificado y no pudimos enviarte el código. Intentá de nuevo en un rato.",
				);
			}

			const local = normalizeBoliviaPhone(busqueda.telefono);
			const params = new URLSearchParams({ phone: local, modo: "registro" });
			if (redirectPermitido) {
				params.set("redirect", redirectPermitido);
			}
			if (limitado) {
				params.set("envio", "limite");
			}

			return {
				status: "success",
				message: limitado
					? `Tu celular todavía no está verificado. ${MUCHOS_CODIGOS}`
					: `Tu celular todavía no está verificado. Te enviamos un código al +591 ${local}.`,
				nextStepHref: `/auth/verificar?${params.toString()}`,
				usuario,
			};
		}

		const credencialesInvalidas =
			signInError.code === "invalid_credentials" ||
			/invalid login credentials/i.test(signInError.message);

		if (!credencialesInvalidas) {
			// Only real server/network failures give the attempt back; 4xx rejections
			// (rate limit, banned user, ...) keep counting towards the lockout.
			const status = (signInError as { status?: number }).status;
			if (status === undefined || status < 400 || status >= 500) {
				await liberarReserva();
			}
			return error(FALLA_TEMPORAL);
		}

		return error(INCORRECTOS);
	}

	const user = data.user;

	if (!user || !data.session) {
		await liberarReserva();
		return error(FALLA_TEMPORAL);
	}

	await limpiarIntentosLogin(admin, claveIntentos);

	const jar = await cookies();
	const equipo = leerFicha(jar.get(EQUIPO)?.value);
	const desafio = ficha();
	const mantener = texto(formData, "mantener") === "on";
	const recordar = texto(formData, "recordar") === "on";
	const debil = !cumpleReglasContrasena(parsed.data.password);
	const { data: paso, error: fallo } = await admin.rpc("iniciar_desafio_login", {
		p_usuario_id: user.id,
		p_desafio: hashFicha(desafio),
		p_equipo: equipo ? hashFicha(equipo) : "",
		p_recordar: recordar,
		p_mantener: mantener,
		p_debil: debil,
		p_destino: redirectPermitido ?? "",
	});
	if (fallo) return error(FALLA_TEMPORAL);
	if (paso === "confiable") {
		return finalizarIngreso(pendiente, admin, user.id, { usuario, mantener, debil, destino: redirectPermitido });
	}
	if (paso !== "sms") return error(FALLA_TEMPORAL);

	// Supabase usa el proveedor Twilio Verify del proyecto. La sesión de contraseña
	// queda aislada y nunca se guarda ni se envía al navegador en este camino.
	const envio = await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
	if (envio.error) {
		return error(envio.error.code === LIMITE_DE_CODIGOS ? MUCHOS_CODIGOS : FALLA_TEMPORAL);
	}
	const valorDesafio = debil && recordar ? desafio + SUFIJO_EQUIPO_DIFERIDO : desafio;
	jar.set(DESAFIO, valorDesafio, opciones(300));
	return {
		status: "success", usuario, message: "Te enviamos un código de verificación.",
		nextStepHref: "/auth/login-sms",
	};
}
