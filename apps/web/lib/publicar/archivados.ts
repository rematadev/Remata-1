import "server-only";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type Archivado = { id: string; titulo: string };

/** Lo que se archivó solo por inactividad; las pausas de moderación no entran. */
export async function getArchivados(userId: string): Promise<Archivado[] | null> {
	const db = await createServerSupabaseClient();
	if (!db) return [];
	const { data, error } = await db
		.from("productos")
		.select("id, titulo")
		.eq("vendedor_id", userId)
		.eq("estado", "archivado")
		.not("archivado_inactivo_en" as never, "is", null)
		.order("created_at", { ascending: false });
	if (error) {
		console.error("archivados: no se pudo leer productos", error.code);
		return null;
	}
	return data as Archivado[];
}
