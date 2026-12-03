"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { UpdateProfileActionState } from "@/lib/auth/actions/update-profile-state";
import { z } from "zod";

const updateNameSchema = z.object({
	fullName: z
		.string()
		.trim()
		.min(3, "Tu nombre necesita al menos 3 caracteres.")
		.max(80, "Mantenelo dentro de 80 caracteres."),
});

export async function updateProfile(
	_previousState: UpdateProfileActionState,
	formData: FormData,
): Promise<UpdateProfileActionState> {
	const parsed = updateNameSchema.safeParse({
		fullName:
			typeof formData.get("fullName") === "string"
				? formData.get("fullName")
				: "",
	});

	if (!parsed.success) {
		return {
			status: "error",
			message: "Revisá el nombre.",
			fieldErrors: parsed.error.flatten().fieldErrors,
		};
	}

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return {
			status: "error",
			message: "No hay conexión con Supabase en este entorno.",
			fieldErrors: {},
		};
	}

	const {
		data: { user },
		error: userError,
	} = await supabase.auth.getUser();

	if (userError || !user) {
		return {
			status: "error",
			message: "Tu sesión expiró. Volvé a ingresar.",
			fieldErrors: {},
		};
	}

	const { error: updateError } = await supabase
		.schema("public")
		.from("usuarios")
		.update({ nombre_completo: parsed.data.fullName })
		.eq("id", user.id);

	if (updateError) {
		return {
			status: "error",
			message: "No pudimos actualizar tu nombre. Intentá de nuevo.",
			fieldErrors: {},
		};
	}

	return {
		status: "success",
		message: "Nombre actualizado.",
		fieldErrors: {},
	};
}
