"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { UpdateStoreActionState } from "@/lib/auth/actions/update-store-state";
import { storeSlugSchema } from "@/lib/validations/auth/profile";
import { z } from "zod";

const updateStoreSchema = z.object({
	slug: storeSlugSchema,
	fullName: z
		.string()
		.trim()
		.min(3, "Tu nombre necesita al menos 3 caracteres.")
		.max(80, "Mantenelo dentro de 80 caracteres."),
});

export async function updateStore(
	_previousState: UpdateStoreActionState,
	formData: FormData,
): Promise<UpdateStoreActionState> {
	const raw = {
		slug: typeof formData.get("slug") === "string" ? formData.get("slug") : "",
		fullName:
			typeof formData.get("fullName") === "string"
				? formData.get("fullName")
				: "",
	};

	const parsed = updateStoreSchema.safeParse(raw);

	if (!parsed.success) {
		return {
			status: "error",
			message: "Revisá los campos marcados.",
			fieldErrors: parsed.error.flatten().fieldErrors,
		};
	}

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return {
			status: "success",
			message: "Cambios simulados (sin Supabase).",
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

	const db = supabase.schema("public");

	// Verificar que el slug no esté ocupado por otro usuario
	const { data: existingStore } = await db
		.from("tiendas")
		.select("usuario_id, slug")
		.eq("slug", parsed.data.slug)
		.maybeSingle();

	if (existingStore && existingStore.usuario_id !== user.id) {
		return {
			status: "error",
			message: null,
			fieldErrors: { slug: ["Ese nombre ya está ocupado por otra tienda."] },
		};
	}

	// Actualizar nombre del vendedor
	const { error: nameError } = await db
		.from("usuarios")
		.update({ nombre_completo: parsed.data.fullName })
		.eq("id", user.id);

	if (nameError) {
		return {
			status: "error",
			message: "No pudimos actualizar tu nombre. Intentá de nuevo.",
			fieldErrors: {},
		};
	}

	// Actualizar slug de la tienda
	const { error: slugError } = await db
		.from("tiendas")
		.update({ slug: parsed.data.slug })
		.eq("usuario_id", user.id);

	if (slugError) {
		// Si falla el constraint unique
		if (
			slugError.message.includes("unique") ||
			slugError.message.includes("duplicate")
		) {
			return {
				status: "error",
				message: null,
				fieldErrors: { slug: ["Ese nombre ya está ocupado."] },
			};
		}

		return {
			status: "error",
			message: "No pudimos actualizar el slug de tu tienda. Intentá de nuevo.",
			fieldErrors: {},
		};
	}

	return {
		status: "success",
		message: "Tienda actualizada.",
		fieldErrors: {},
	};
}
