"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { storeSlugSchema } from "@/lib/validations/auth/profile";
import {
	SLUG_EN_USO_MENSAJE,
	type CrearTiendaActionState,
} from "@/lib/tienda/crear-tienda-state";

const crearTiendaSchema = z.object({ slug: storeSlugSchema });

const EDITAR_TIENDA = "/tienda/editar";

function esViolacionUnica(error: { code?: string; message: string }, restriccion: string) {
	return error.code === "23505" && error.message.includes(restriccion);
}

/**
 * Creates the signed-in user's (optional) store under the own-row RLS on
 * tiendas, then moves their products without a store into it.
 */
export async function crearTienda(
	_previousState: CrearTiendaActionState,
	formData: FormData,
): Promise<CrearTiendaActionState> {
	const slug = formData.get("slug");
	const parsed = crearTiendaSchema.safeParse({ slug: typeof slug === "string" ? slug : "" });

	if (!parsed.success) {
		return {
			status: "error",
			message: "Revisá el nombre de tu tienda.",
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

	const db = supabase.schema("public");

	const { data: tiendaConSlug, error: consultaError } = await db
		.from("tiendas")
		.select("usuario_id")
		.eq("slug", parsed.data.slug)
		.maybeSingle();

	if (consultaError) {
		console.error("crearTienda: no se pudo revisar el nombre", consultaError);
		return {
			status: "error",
			message: "No pudimos crear tu tienda. Intentá de nuevo.",
			fieldErrors: {},
		};
	}

	if (tiendaConSlug) {
		if (tiendaConSlug.usuario_id === user.id) {
			redirect(EDITAR_TIENDA);
		}
		return { status: "error", message: null, fieldErrors: { slug: [SLUG_EN_USO_MENSAJE] } };
	}

	const { data: tienda, error: insertError } = await db
		.from("tiendas")
		.insert({ usuario_id: user.id, slug: parsed.data.slug })
		.select("id")
		.single();

	if (insertError || !tienda) {
		if (insertError && esViolacionUnica(insertError, "tiendas_usuario_id_key")) {
			// Already has a store (e.g. a double submit): show it.
			redirect(EDITAR_TIENDA);
		}

		if (insertError && esViolacionUnica(insertError, "tiendas_slug_key")) {
			return { status: "error", message: null, fieldErrors: { slug: [SLUG_EN_USO_MENSAJE] } };
		}

		console.error("crearTienda: no se pudo crear la tienda", insertError);
		return {
			status: "error",
			message: "No pudimos crear tu tienda. Intentá de nuevo.",
			fieldErrors: {},
		};
	}

	// Products published before the store existed now show up in it.
	const { data: vinculados, error: vincularError } = await db
		.from("productos")
		.update({ tienda_id: tienda.id })
		.eq("vendedor_id", user.id)
		.is("tienda_id", null)
		.select("id");

	if (vincularError) {
		console.error("crearTienda: no se pudieron vincular los productos", vincularError);
	}

	revalidatePath(EDITAR_TIENDA);
	revalidatePath("/perfil");
	revalidatePath("/vender");

	const conSubastas = !vincularError && (vinculados?.length ?? 0) > 0;
	redirect(conSubastas ? `${EDITAR_TIENDA}?creada=1&vinculadas=1` : `${EDITAR_TIENDA}?creada=1`);
}
