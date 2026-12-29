"use server";

import { buildAuthPath } from "@/lib/auth/build-auth-path";
import { leerAlta, rutaAlta } from "@/lib/auth/alta";
import { resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import {
	createServerSupabaseClient,
	type SupabasePublicClient,
} from "@/lib/supabase/server";
import type { CompletarPerfilActionState } from "@/lib/auth/actions/complete-profile-state";
import {
	mapearErrorDatosCuenta,
	REVISAR_DATOS_MENSAJE,
} from "@/lib/auth/datos-cuenta-errores";
import { nombreUsuarioSchema } from "@/lib/validations/auth/nombre-usuario";
import {
	datosCuentaDesdeFormData,
	type DatosCuentaInput,
	profileCompletionSchema,
} from "@/lib/validations/auth/profile";
import {
	fromBoliviaE164,
	normalizeBoliviaPhone,
} from "@/lib/validations/auth/phone";

type SupabaseServerClient = SupabasePublicClient;
type DatosCuenta = DatosCuentaInput;

const USUARIO_OCUPADO: CompletarPerfilActionState = {
	status: "error",
	message: "Alguien eligió ese usuario antes que vos. Elegí otro para seguir.",
	fieldErrors: { nombreUsuario: ["Ese usuario ya está en uso. Elegí otro."] },
	redirectTo: null,
};

// 'Ese usuario ya está en uso.' (23505) for a taken username; a raw unique
// violation names usuarios_nombre_usuario_key.
function isNombreUsuarioConflict(message: string | undefined) {
	if (!message) {
		return false;
	}

	return (
		message === "Ese usuario ya está en uso." ||
		message.includes("usuarios_nombre_usuario_key")
	);
}

function datosCuentaError(message: string | undefined): CompletarPerfilActionState | null {
	const fieldErrors = mapearErrorDatosCuenta(message);

	return fieldErrors
		? { status: "error", message: REVISAR_DATOS_MENSAJE, fieldErrors, redirectTo: null }
		: null;
}

// nombre_completo is NOT NULL; the usuarios trigger recomputes it from
// nombre + apellido, this only satisfies the insert.
function nombreCompletoDe(datos: DatosCuenta) {
	return `${datos.nombre} ${datos.apellido}`.slice(0, 80).trim();
}

async function upsertOwnProfile(
	supabase: SupabaseServerClient,
	input: {
		userId: string;
		datos: DatosCuenta;
		phone: string;
		nombreUsuario: string | null;
	},
): Promise<CompletarPerfilActionState | null> {
	const { error } = await supabase.schema("public").from("usuarios").upsert(
		{
			id: input.userId,
			telefono: input.phone,
			nombre_completo: nombreCompletoDe(input.datos),
			nombre: input.datos.nombre,
			apellido: input.datos.apellido,
			email: input.datos.email,
			ciudad: input.datos.ciudad,
			zona: input.datos.zona,
			mostrar_telefono: input.datos.mostrarTelefono,
			...(input.nombreUsuario ? { nombre_usuario: input.nombreUsuario } : {}),
		},
		{ onConflict: "id" },
	);

	if (!error) {
		return null;
	}

	if (isNombreUsuarioConflict(error.message)) {
		return USUARIO_OCUPADO;
	}

	const datosState = datosCuentaError(error.message);

	if (datosState) {
		return datosState;
	}

	return {
		status: "error",
		message: "No pudimos guardar tu perfil inicial. Inténtalo nuevamente.",
		fieldErrors: {},
		redirectTo: null,
	};
}

export async function completeProfile(
	_previousState: CompletarPerfilActionState,
	formData: FormData,
): Promise<CompletarPerfilActionState> {
	const redirect = formData.get("redirect");
	const safeRedirectTarget = resolveAuthRedirect(
		typeof redirect === "string" ? redirect : null,
	);
	const alta = await leerAlta();
	if (alta.estado !== 'ok' && alta.estado !== 'sin-sesion') {
		return {
			status: 'error',
			message: alta.estado === 'suspendida' ? 'Tu cuenta está suspendida.' : 'No pudimos verificar tu alta. Pedí un código nuevo para seguir.',
			fieldErrors: {},
			redirectTo: null,
		};
	}
	const parsedInput = profileCompletionSchema.safeParse({
		...datosCuentaDesdeFormData(formData),
		phone: alta.estado === 'ok' ? alta.telefono : normalizeBoliviaPhone(String(formData.get('phone') ?? '')),
	});

	if (!parsedInput.success) {
		return {
			status: "error",
			message: "Hay datos que necesitan revisión antes de crear tu cuenta.",
			fieldErrors: parsedInput.error.flatten().fieldErrors,
			redirectTo: null,
		};
	}

	if (alta.estado === 'ok') {
		if (!alta.datosPendientes) {
			return {
				status: 'error',
				message: 'El perfil ya se completó. No guardamos estos cambios. Recargá la página para seguir.',
				fieldErrors: {},
				redirectTo: null,
			};
		}
		const { data, error } = await alta.guardarPerfil(parsedInput.data);
		if (error || !data) {
			return datosCuentaError(error?.message) ?? {
				status: 'error',
				message: 'No pudimos guardar tu perfil inicial. Recargá la página e intentá de nuevo.',
				fieldErrors: {},
				redirectTo: null,
			};
		}
		return {
			status: 'success',
			message: 'Perfil guardado. Ahora confirmá tu usuario y contraseña.',
			fieldErrors: {},
			redirectTo: rutaAlta('/auth/crear-acceso', redirect),
		};
	}

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return {
			status: "error",
			message:
				"La pantalla ya está lista, pero este entorno todavía no tiene Supabase conectado para guardar el perfil.",
			fieldErrors: {},
			redirectTo: null,
		};
	}

	const {
		data: { user },
		error: userError,
	} = await supabase.auth.getUser();

	if (userError || !user) {
		return {
			status: "error",
			message: "Tu sesión ya no está activa. Vuelve a ingresar con tu celular.",
			fieldErrors: {},
			redirectTo: null,
		};
	}

	const sessionPhone = fromBoliviaE164(user.phone);

	if (!sessionPhone || sessionPhone !== parsedInput.data.phone) {
		return {
			status: "error",
			message:
				"El número verificado no coincide con la sesión actual. Vuelve a pedir tu código.",
			fieldErrors: {
				phone: ["Tu sesión cambió. Pide un código nuevo para seguir."],
			},
			redirectTo: null,
		};
	}

	const { data: existingProfile, error: existingProfileError } = await supabase
		.schema("public")
		.from("usuarios")
		.select("id, nombre_usuario")
		.eq("id", user.id)
		.maybeSingle();

	if (existingProfileError) {
		return {
			status: "error",
			message:
				"No pudimos confirmar si tu cuenta ya fue creada. Inténtalo nuevamente en un rato.",
			fieldErrors: {},
			redirectTo: null,
		};
	}

	// Signup username (S2): the one chosen in the form when the signup one was
	// taken, otherwise the one stored in user_metadata by registrarCuenta.
	// Never sent when the profile already has one (it is immutable).
	let nombreUsuario: string | null = null;

	if (!existingProfile?.nombre_usuario) {
		const formNombreUsuario = formData.get("nombreUsuario");
		const metadataNombreUsuario: unknown = user.user_metadata?.nombre_usuario;
		const candidato =
			typeof formNombreUsuario === "string" && formNombreUsuario.trim()
				? formNombreUsuario
				: typeof metadataNombreUsuario === "string"
					? metadataNombreUsuario
					: null;

		if (candidato !== null) {
			const parsedNombreUsuario = nombreUsuarioSchema.safeParse(candidato);

			if (!parsedNombreUsuario.success) {
				return {
					status: "error",
					message: "Hay datos que necesitan revisión antes de crear tu cuenta.",
					fieldErrors: {
						nombreUsuario: [
							parsedNombreUsuario.error.issues[0]?.message ?? "Revisá el usuario.",
						],
					},
					redirectTo: null,
				};
			}

			nombreUsuario = parsedNombreUsuario.data;
		}
	}

	const datos: DatosCuenta = {
		nombre: parsedInput.data.nombre,
		apellido: parsedInput.data.apellido,
		email: parsedInput.data.email,
		ciudad: parsedInput.data.ciudad,
		zona: parsedInput.data.zona,
		mostrarTelefono: parsedInput.data.mostrarTelefono,
	};

	const profileState = await upsertOwnProfile(supabase, {
		userId: user.id,
		datos,
		phone: parsedInput.data.phone,
		nombreUsuario,
	});

	if (profileState) {
		return profileState;
	}

	if (!existingProfile?.nombre_usuario && !nombreUsuario) {
		return {
			status: "success",
			message: "Perfil guardado. Ahora elegí tu usuario y contraseña.",
			fieldErrors: {},
			redirectTo: buildAuthPath("/auth/crear-acceso", safeRedirectTarget),
		};
	}

	return {
		status: "success",
		message: existingProfile
			? "Tu perfil quedó actualizado y listo para entrar a Remata."
			: "Tu cuenta ya quedó lista para entrar a Remata.",
		fieldErrors: {},
		redirectTo: safeRedirectTarget,
	};
}
