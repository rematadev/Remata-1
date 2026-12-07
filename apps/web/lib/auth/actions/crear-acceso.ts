"use server";

import type { CrearAccesoActionState } from "@/lib/auth/actions/crear-acceso-state";
import { buildAuthPath } from "@/lib/auth/build-auth-path";
import { sesionTieneCodigoReciente } from "@/lib/auth/codigo-reciente";
import { CONTRASENA_FILTRADA, contrasenaFiltrada } from "@/lib/auth/contrasena-filtrada";
import { marcarContrasenaActualizada } from "@/lib/auth/marcar-contrasena-actualizada";
import { resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createServerSupabaseClient, type SupabasePublicClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import {
	NOMBRE_USUARIO_FORMATO_MENSAJE,
	nombreUsuarioSchema,
} from "@/lib/validations/auth/nombre-usuario";
import { nuevaContrasenaSchema } from "@/lib/validations/auth/nueva-contrasena";
import { CONTRASENA_NO_CUMPLE_REQUISITOS } from "@/lib/validations/auth/password";

type Funcion = Database["public"]["Functions"]["establecer_nombre_usuario"];

type EstablecerNombreUsuarioRpc = (
	fn: "establecer_nombre_usuario",
	args: Funcion["Args"],
) => Promise<{ data: Funcion["Returns"] | null; error: { message: string } | null }>;

const REVISAR_DATOS = "Revisá los datos marcados.";
const MISMA_CONTRASENA = "La contraseña nueva tiene que ser distinta a la anterior.";
const SESION_VENCIDA = "Tu sesión venció. Entrá de nuevo con tu código.";

// Spanish errors returned by public.establecer_nombre_usuario.
const RPC_USUARIO_OCUPADO = "Ese usuario ya está en uso.";
const RPC_YA_TIENE_USUARIO = "Tu cuenta ya tiene un usuario.";
const RPC_SIN_PERFIL = "Primero completa tu perfil.";
const RPC_SIN_SESION = "Tu sesión ya no está activa.";

type Campos = CrearAccesoActionState["fieldErrors"];

function texto(formData: FormData, campo: string) {
	const valor = formData.get(campo);
	return typeof valor === "string" ? valor : "";
}

function error(
	message: string,
	nombreUsuarioFijado: string | null,
	fieldErrors: Campos = {},
	nextStepHref: string | null = null,
): CrearAccesoActionState {
	return { status: "error", message, fieldErrors, nextStepHref, nombreUsuarioFijado };
}

async function leerNombreUsuario(supabase: SupabasePublicClient, userId: string) {
	const { data, error: lecturaError } = await supabase
		.schema("public")
		.from("usuarios")
		.select("nombre_usuario, nombre, apellido, email")
		.eq("id", userId)
		.maybeSingle();

	if (lecturaError) {
		return { estado: "error" as const };
	}

	if (!data) {
		return { estado: "sin-perfil" as const };
	}

	return {
		estado: "ok" as const,
		nombreUsuario: data.nombre_usuario,
		// S7: nombre, apellido and email still to fill in after this step.
		datosPendientes: !data.nombre || !data.apellido || !data.email,
	};
}

function respuestaRpc(data: unknown): { ok: boolean; error: string | null } {
	if (typeof data !== "object" || data === null) {
		return { ok: false, error: null };
	}

	const { ok, error: mensaje } = data as { ok?: unknown; error?: unknown };
	return { ok: ok === true, error: typeof mensaje === "string" ? mensaje : null };
}

/**
 * Accounts from before usernames (S4): set the username (immutable) and then
 * the password. If the password fails, the username stays and the next submit
 * only retries the password.
 */
export async function crearAcceso(
	_previousState: CrearAccesoActionState,
	formData: FormData,
): Promise<CrearAccesoActionState> {
	const redirect = texto(formData, "redirect");
	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return error("Crear tu acceso no está disponible en este entorno.", null);
	}

	const {
		data: { user },
	} = await supabase.auth.getUser();

	if (!user) {
		return error(SESION_VENCIDA, null);
	}

	// Setting a password needs an SMS code verified in the last 10 minutes.
	if (!(await sesionTieneCodigoReciente(supabase))) {
		return error("Por seguridad, pedí un código nuevo para crear tu acceso.", null);
	}

	const perfil = await leerNombreUsuario(supabase, user.id);

	if (perfil.estado === "error") {
		return error("No pudimos revisar tu cuenta en este momento. Intentá de nuevo en un rato.", null);
	}

	if (perfil.estado === "sin-perfil") {
		return error(
			"Primero completá tu perfil.",
			null,
			{},
			buildAuthPath("/auth/completar-perfil", redirect || undefined),
		);
	}

	let nombreUsuarioFijado = perfil.nombreUsuario;
	const fieldErrors: Campos = {};
	let nombreUsuarioNuevo: string | null = null;

	if (!nombreUsuarioFijado) {
		const parsedNombre = nombreUsuarioSchema.safeParse(texto(formData, "nombreUsuario"));

		if (parsedNombre.success) {
			nombreUsuarioNuevo = parsedNombre.data;
		} else {
			fieldErrors.nombreUsuario = [
				parsedNombre.error.issues[0]?.message ?? NOMBRE_USUARIO_FORMATO_MENSAJE,
			];
		}
	}

	const parsedPassword = nuevaContrasenaSchema.safeParse({
		password: texto(formData, "password"),
		confirmarPassword: texto(formData, "confirmarPassword"),
	});

	if (!parsedPassword.success) {
		Object.assign(fieldErrors, parsedPassword.error.flatten().fieldErrors);
	}

	if (!parsedPassword.success || Object.keys(fieldErrors).length > 0) {
		return error(REVISAR_DATOS, nombreUsuarioFijado, fieldErrors);
	}

	// S4: checked before fixing the username, so a rejected password changes
	// nothing. null (check unavailable) lets it through; it is already logged.
	if ((await contrasenaFiltrada(parsedPassword.data.password)) === true) {
		return error(REVISAR_DATOS, nombreUsuarioFijado, { password: [CONTRASENA_FILTRADA] });
	}

	if (nombreUsuarioNuevo) {
		// bind: rpc is a class method that reads this.rest (same pattern as the other RPC callers).
		const rpc = supabase.rpc.bind(supabase) as unknown as EstablecerNombreUsuarioRpc;
		const { data, error: rpcError } = await rpc("establecer_nombre_usuario", {
			p_nombre_usuario: nombreUsuarioNuevo,
		});
		const resultado = respuestaRpc(data);

		if (rpcError) {
			return error(
				"No pudimos guardar tu usuario en este momento. Intentá de nuevo en un rato.",
				null,
			);
		}

		if (resultado.ok) {
			nombreUsuarioFijado = nombreUsuarioNuevo;
		} else if (resultado.error === RPC_USUARIO_OCUPADO) {
			return error(REVISAR_DATOS, null, {
				nombreUsuario: ["Ese usuario ya está en uso. Elegí otro."],
			});
		} else if (resultado.error === NOMBRE_USUARIO_FORMATO_MENSAJE) {
			return error(REVISAR_DATOS, null, { nombreUsuario: [NOMBRE_USUARIO_FORMATO_MENSAJE] });
		} else if (resultado.error === RPC_YA_TIENE_USUARIO) {
			// A concurrent submit set it first: keep that one and continue with the password.
			const actual = await leerNombreUsuario(supabase, user.id);
			nombreUsuarioFijado = actual.estado === "ok" ? actual.nombreUsuario : null;
		} else if (resultado.error === RPC_SIN_PERFIL) {
			return error(
				"Primero completá tu perfil.",
				null,
				{},
				buildAuthPath("/auth/completar-perfil", redirect || undefined),
			);
		} else if (resultado.error === RPC_SIN_SESION) {
			return error(SESION_VENCIDA, null);
		} else {
			return error(
				"No pudimos guardar tu usuario en este momento. Intentá de nuevo en un rato.",
				null,
			);
		}
	}

	const { error: updateError } = await supabase.auth.updateUser({
		password: parsedPassword.data.password,
	});

	if (updateError) {
		if (updateError.code === "same_password") {
			return error(MISMA_CONTRASENA, nombreUsuarioFijado, { password: [MISMA_CONTRASENA] });
		}

		if (updateError.code === "weak_password") {
			return error(REVISAR_DATOS, nombreUsuarioFijado, {
				password: [CONTRASENA_NO_CUMPLE_REQUISITOS],
			});
		}

		return error(
			"Tu usuario quedó guardado, pero no pudimos guardar tu contraseña. Intentá de nuevo.",
			nombreUsuarioFijado,
		);
	}

	// Not fatal: if it fails, the middleware sends the user to /auth/actualizar-contrasena.
	const marcado = await marcarContrasenaActualizada(user.id);

	if (!marcado.ok) {
		console.error("[crearAcceso] marcar_contrasena_actualizada falló");
	}

	return {
		status: "success",
		message: "Listo, ya podés entrar con tu usuario y contraseña.",
		fieldErrors: {},
		nextStepHref: perfil.datosPendientes
			? buildAuthPath("/auth/completar-datos", redirect || undefined)
			: resolveAuthRedirect(redirect),
		nombreUsuarioFijado,
	};
}
