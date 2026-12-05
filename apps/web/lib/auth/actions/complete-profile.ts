"use server";

import { resolveAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import {
	createServerSupabaseClient,
	type SupabasePublicClient,
} from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import type { CompleteProfileActionState } from "@/lib/types/auth";
import { profileCompletionSchema } from "@/lib/validations/auth/profile";
import {
	fromBoliviaE164,
	normalizeBoliviaPhone,
} from "@/lib/validations/auth/phone";

type SupabaseServerClient = SupabasePublicClient;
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
		fullName: string;
		phone: string;
		keepSellerEnabled: boolean;
	},
): Promise<CompleteProfileActionState | null> {
	const { error } = await supabase.schema("public").from("usuarios").upsert(
		{
			id: input.userId,
			telefono: input.phone,
			nombre_completo: input.fullName,
			es_vendedor: input.keepSellerEnabled,
		},
		{ onConflict: "id" },
	);

	if (!error) {
		return null;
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
		fullName: string;
		phone: string;
		storeSlug: string;
	},
): Promise<CompleteProfileActionState | null> {
	// bind: rpc is a class method that reads this.rest.
	const completeVendedorOnboarding = supabase.rpc.bind(
		supabase,
	) as unknown as CompleteVendedorOnboardingRpc;

	const { error } = await completeVendedorOnboarding(
		"complete_vendedor_onboarding",
		{
			p_nombre_completo: input.fullName,
			p_telefono: input.phone,
			p_store_slug: input.storeSlug,
		},
	);

	if (!error) {
		return null;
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
	_previousState: CompleteProfileActionState,
	formData: FormData,
): Promise<CompleteProfileActionState> {
	const redirect = formData.get("redirect");
	const safeRedirectTarget = resolveAuthRedirect(
		typeof redirect === "string" ? redirect : null,
	);
	const parsedInput = profileCompletionSchema.safeParse({
		fullName:
			typeof formData.get("fullName") === "string"
				? String(formData.get("fullName"))
				: "",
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
		.select("id, es_vendedor")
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

	if (parsedInput.data.isSeller && parsedInput.data.storeSlug) {
		const sellerProvisioningState = await completeSellerOnboarding(supabase, {
			fullName: parsedInput.data.fullName,
			phone: parsedInput.data.phone,
			storeSlug: parsedInput.data.storeSlug,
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
		fullName: parsedInput.data.fullName,
		phone: parsedInput.data.phone,
		keepSellerEnabled: existingProfile?.es_vendedor ?? false,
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
