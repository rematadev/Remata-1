"use server";

import { resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import {
	createServerSupabaseClient,
	type SupabasePublicClient,
} from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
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
type CompleteVendedorOnboardingArgs =
	Database["public"]["Functions"]["complete_vendedor_onboarding"]["Args"];

type CompleteVendedorOnboardingRpc = (
	fn: "complete_vendedor_onboarding",
	args: CompleteVendedorOnboardingArgs,
) => Promise<{
	error: {
		message?: string;
	} | null;
}>;

const USUARIO_OCUPADO: CompletarPerfilActionState = {
	status: "error",
	message: "Alguien eligió ese usuario antes que vos. Elegí otro para seguir.",
	fieldErrors: { nombreUsuario: ["Ese usuario ya está en uso. Elegí otro."] },
	redirectTo: null,
};

// complete_vendedor_onboarding raises 'Ese usuario ya está en uso.' (23505) for
// a taken username; a raw unique violation names usuarios_nombre_usuario_key.
// Checked before the slug conflict, whose pattern also matches "duplicate key".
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

function isStoreSlugConflict(message: string | undefined) {
	if (!message) {
		return false;
	}

	return /tiendas_slug_key|duplicate key value|already exists/i.test(message);
}

async function upsertBuyerProfile(
	supabase: SupabaseServerClient,
	input: {
		userId: string;
		datos: DatosCuenta;
		phone: string;
		keepSellerEnabled: boolean;
		nombreUsuario: string | null;
	},
): Promise<CompletarPerfilActionState | null> {
	const { error } = await supabase.schema("public").from("usuarios").upsert(
		{
			id: input.userId,
			telefono: input.phone,
			nombre_completo: nombreCompletoDe(input.datos),
			es_vendedor: input.keepSellerEnabled,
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

async function completeSellerOnboarding(
	supabase: SupabaseServerClient,
	input: {
		datos: DatosCuenta;
		phone: string;
		storeSlug: string;
		nombreUsuario: string | null;
	},
): Promise<CompletarPerfilActionState | null> {
	// bind: rpc is a class method that reads this.rest.
	const completeVendedorOnboarding = supabase.rpc.bind(
		supabase,
	) as unknown as CompleteVendedorOnboardingRpc;

	const { error } = await completeVendedorOnboarding(
		"complete_vendedor_onboarding",
		{
			p_nombre_completo: nombreCompletoDe(input.datos),
			p_telefono: input.phone,
			p_store_slug: input.storeSlug,
			p_nombre: input.datos.nombre,
			p_apellido: input.datos.apellido,
			p_email: input.datos.email,
			p_ciudad: input.datos.ciudad,
			p_zona: input.datos.zona,
			p_mostrar_telefono: input.datos.mostrarTelefono,
			...(input.nombreUsuario ? { p_nombre_usuario: input.nombreUsuario } : {}),
		},
	);

	if (!error) {
		return null;
	}

	if (isNombreUsuarioConflict(error.message)) {
		return USUARIO_OCUPADO;
	}

	// Before the slug check: a raw usuarios_email_key error also says "duplicate key".
	const datosState = datosCuentaError(error.message);

	if (datosState) {
		return datosState;
	}

	if (isStoreSlugConflict(error.message)) {
		return {
			status: "error",
			message:
				"Ese nombre de tienda se ocupó antes de confirmar el alta completa. Elige otro para seguir.",
			fieldErrors: {
				storeSlug: [
					"Ese nombre ya no está disponible. Elige otro para seguir.",
				],
			},
			redirectTo: null,
		};
	}

	return {
		status: "error",
		message:
			"No pudimos completar tu alta de vendedor en una sola operación. Inténtalo nuevamente.",
		fieldErrors: {
			storeSlug: ["No llegamos a confirmar tu tienda todavía."],
		},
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
	const parsedInput = profileCompletionSchema.safeParse({
		...datosCuentaDesdeFormData(formData),
		phone:
			typeof formData.get("phone") === "string"
				? normalizeBoliviaPhone(String(formData.get("phone")))
				: "",
		isSeller: formData.get("isSeller") === "on",
		storeSlug:
			typeof formData.get("storeSlug") === "string"
				? String(formData.get("storeSlug"))
				: undefined,
	});

	if (!parsedInput.success) {
		return {
			status: "error",
			message: "Hay datos que necesitan revisión antes de crear tu cuenta.",
			fieldErrors: parsedInput.error.flatten().fieldErrors,
			redirectTo: null,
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
		.select("id, es_vendedor, nombre_usuario")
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

	if (parsedInput.data.isSeller && parsedInput.data.storeSlug) {
		const sellerProvisioningState = await completeSellerOnboarding(supabase, {
			datos,
			phone: parsedInput.data.phone,
			storeSlug: parsedInput.data.storeSlug,
			nombreUsuario,
		});

		if (sellerProvisioningState) {
			return sellerProvisioningState;
		}

		return {
			status: "success",
			message:
				"Tu perfil vendedor y tu tienda quedaron listos en una sola operación.",
			fieldErrors: {},
			redirectTo: safeRedirectTarget,
		};
	}

	const buyerProfileState = await upsertBuyerProfile(supabase, {
		userId: user.id,
		datos,
		phone: parsedInput.data.phone,
		keepSellerEnabled: existingProfile?.es_vendedor ?? false,
		nombreUsuario,
	});

	if (buyerProfileState) {
		return buyerProfileState;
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
