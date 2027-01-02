"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { UpdateStoreActionState } from "@/lib/auth/actions/update-store-state";
import { storeSlugSchema } from "@/lib/validations/auth/profile";
import { z } from "zod";

// Only the store: personal data (nombre, apellido) is edited in /perfil.
const updateStoreSchema = z.object({
	slug: storeSlugSchema,
});

export async function updateStore(
	_previousState: UpdateStoreActionState,
	formData: FormData,
): Promise<UpdateStoreActionState> {
	const raw = {
		slug: typeof formData.get("slug") === "string" ? formData.get("slug") : "",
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
	// Si no se puede saber, la restricción única frena el duplicado.
	const { data: disponible } = await db.rpc("tienda_disponible" as never, { p_slug: parsed.data.slug } as never);

	if (disponible === false) {
		return {
			status: "error",
			message: null,
			fieldErrors: { slug: ["Ese nombre ya está ocupado por otra tienda."] },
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

	revalidatePath("/tienda/editar");

	return {
		status: "success",
		message: "Tienda actualizada.",
		fieldErrors: {},
	};
}
