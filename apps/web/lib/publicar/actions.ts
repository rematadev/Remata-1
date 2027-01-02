"use server";

import { CORREGIDA_AL_PUBLICAR, corregidaPorRemata } from "@/lib/moderacion/corregida-por-remata";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { PublicarActionState } from "@/lib/publicar/action-state";
import {
	publicarProductoSchema,
	fotosSchema,
} from "@/lib/validations/publicar/producto";
import type { DuracionSubasta } from "@/lib/validations/publicar/producto";
import type { CondicionProducto, Database, Json } from "@/lib/supabase/types";

type Funcion = "publicar_subasta" | "publicar_borrador";
type PublicarRpc = (
	fn: Funcion,
	args: Database["public"]["Functions"]["publicar_subasta"]["Args"],
) => PromiseLike<{ data: Json | null; error: { code?: string } | null }>;

function validarFormulario(formData: FormData) {
	// Extraer campos del form
	const rawInput = {
		titulo: formData.get("titulo"),
		descripcion: formData.get("descripcion"),
		categoriaId: formData.get("categoriaId"),
		subcategoriaId: formData.get("subcategoriaId"),
		condicion: formData.get("condicion"),
		precioBase: formData.get("precioBase"),
		incrementoMinimo: formData.get("incrementoMinimo"),
		duracion: formData.get("duracion"),
	};

	return publicarProductoSchema.safeParse({
		titulo: typeof rawInput.titulo === "string" ? rawInput.titulo : "",
		descripcion:
			typeof rawInput.descripcion === "string" ? rawInput.descripcion : "",
		categoriaId:
			typeof rawInput.categoriaId === "string" ? rawInput.categoriaId : "",
		subcategoriaId:
			typeof rawInput.subcategoriaId === "string"
				? rawInput.subcategoriaId
				: "",
		condicion: typeof rawInput.condicion === "string" ? rawInput.condicion : "",
		precioBase:
			typeof rawInput.precioBase === "string" ? rawInput.precioBase : "",
		incrementoMinimo:
			typeof rawInput.incrementoMinimo === "string"
				? rawInput.incrementoMinimo
				: "",
		duracion: typeof rawInput.duracion === "string" ? rawInput.duracion : "",
	});
}

const fallo = (message: string): PublicarActionState => ({
	status: "error",
	message,
	fieldErrors: {},
	subastaId: null,
});

/** La base valida todo, crea lo que haga falta en una sola transacción y pone las fechas. */
async function publicar(funcion: Funcion, formData: FormData): Promise<PublicarActionState> {
	const parsed = validarFormulario(formData);
	const fotos = fotosSchema.safeParse(formData.getAll("fotos"));
	if (!parsed.success || !fotos.success) {
		return {
			...fallo("Hay campos que necesitan revisión."),
			fieldErrors: {
				...parsed.error?.flatten().fieldErrors,
				...(fotos.error && { fotos: [fotos.error.issues[0]!.message] }),
			},
		};
	}
	const productoId = formData.get("productoId");

	const supabase = await createServerSupabaseClient();
	if (!supabase) return fallo("No hay conexión con Supabase en este entorno.");
	const {
		data: { user },
		error: userError,
	} = await supabase.auth.getUser();
	if (userError || !user) return fallo("Necesitás iniciar sesión para publicar.");

	const rpc = supabase.rpc.bind(supabase) as PublicarRpc;
	const { data, error } = await rpc(funcion, {
		p_producto_id: typeof productoId === "string" ? productoId : "",
		p_titulo: parsed.data.titulo,
		p_descripcion: parsed.data.descripcion,
		p_categoria_id: parsed.data.categoriaId,
		p_subcategoria_id: parsed.data.subcategoriaId,
		p_condicion: parsed.data.condicion as CondicionProducto,
		p_precio: parsed.data.precioBase,
		p_incremento: parsed.data.incrementoMinimo,
		p_duracion: parsed.data.duracion as DuracionSubasta,
		p_fotos: fotos.data,
	});
	const sinRespuesta = "No pudimos publicar el producto. Intentá de nuevo.";
	if (error || !data || typeof data !== "object" || Array.isArray(data)) {
		if (corregidaPorRemata(error)) return { ...fallo(CORREGIDA_AL_PUBLICAR), codigo: "CORREGIDA_POR_REMATA" };
		const accion = funcion === "publicar_subasta" ? "publicarProducto" : "publicarBorrador";
		console.error(`${accion}: falló ${funcion}`, error?.code);
		return fallo(sinRespuesta);
	}
	if (data.ok !== true || typeof data.subasta_id !== "string") {
		return {
			...fallo(typeof data.error === "string" ? data.error : sinRespuesta),
			codigo: typeof data.codigo === "string" ? data.codigo : undefined,
		};
	}
	return {
		status: "success",
		message: "¡Tu subasta está en vivo!",
		fieldErrors: {},
		subastaId: data.subasta_id,
	};
}

/** Producto y subasta nuevos; repetir con el mismo productoId devuelve la misma subasta. */
export async function publicarProducto(
	_previousState: PublicarActionState,
	formData: FormData,
): Promise<PublicarActionState> {
	return publicar("publicar_subasta", formData);
}

/** Subasta un borrador propio. */
export async function publicarBorrador(
	_previousState: PublicarActionState,
	formData: FormData,
): Promise<PublicarActionState> {
	return publicar("publicar_borrador", formData);
}
