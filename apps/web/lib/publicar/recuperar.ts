"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/lib/supabase/types";

type RecuperarRpc = (
	fn: "recuperar_producto",
	args: Database["public"]["Functions"]["recuperar_producto"]["Args"],
) => PromiseLike<{ data: Json | null; error: { code?: string } | null }>;

const SIN_RESPUESTA = "No pudimos recuperar el producto. Intentá de nuevo.";

/** Vuelve a "Sin publicar"; la base decide quién puede. */
export async function recuperarProducto(productoId: string): Promise<{ error: string | null }> {
	const supabase = await createServerSupabaseClient();
	if (!supabase) return { error: SIN_RESPUESTA };
	const recuperar = supabase.rpc.bind(supabase) as RecuperarRpc;
	const { data, error } = await recuperar("recuperar_producto", { p_producto_id: productoId });
	if (error || !data || typeof data !== "object" || Array.isArray(data)) {
		console.error("recuperarProducto: falló recuperar_producto", error?.code);
		return { error: SIN_RESPUESTA };
	}
	if (data.ok !== true) return { error: typeof data.error === "string" ? data.error : SIN_RESPUESTA };
	revalidatePath("/mis-subastas");
	return { error: null };
}
