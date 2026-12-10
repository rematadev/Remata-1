"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { PublicarActionState } from "@/lib/publicar/action-state";
import {
	publicarProductoSchema,
	duracionAMs,
} from "@/lib/validations/publicar/producto";
import type { DuracionSubasta } from "@/lib/validations/publicar/producto";
import type {
	CondicionProducto,
	EstadoProducto,
	EstadoSubasta,
	Database,
} from "@/lib/supabase/types";

type ProductoInsert = Database["public"]["Tables"]["productos"]["Insert"];
type SubastaInsert = Database["public"]["Tables"]["subastas"]["Insert"];

export async function publicarProducto(
	_previousState: PublicarActionState,
	formData: FormData,
): Promise<PublicarActionState> {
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

	const parsed = publicarProductoSchema.safeParse({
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

	if (!parsed.success) {
		return {
			status: "error",
			message: "Hay campos que necesitan revisión.",
			fieldErrors: parsed.error.flatten().fieldErrors,
			subastaId: null,
		};
	}

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return {
			status: "error",
			message: "No hay conexión con Supabase en este entorno.",
			fieldErrors: {},
			subastaId: null,
		};
	}

	// Verificar sesión
	const {
		data: { user },
		error: userError,
	} = await supabase.auth.getUser();

	if (userError || !user) {
		return {
			status: "error",
			message: "Necesitás iniciar sesión para publicar.",
			fieldErrors: {},
			subastaId: null,
		};
	}

	const db = supabase.schema("public");

	// La tienda es opcional: si el usuario tiene una, el producto queda en ella.
	const { data: tienda, error: tiendaError } = await db
		.from("tiendas")
		.select("id")
		.eq("usuario_id", user.id)
		.maybeSingle();

	if (tiendaError) {
		return {
			status: "error",
			message: "No pudimos crear el producto. Intentá de nuevo.",
			fieldErrors: {},
			subastaId: null,
		};
	}

	// Crear producto
	const productoPayload: ProductoInsert = {
		tienda_id: tienda?.id ?? null,
		vendedor_id: user.id,
		categoria_id: parsed.data.categoriaId,
		subcategoria_id: parsed.data.subcategoriaId,
		titulo: parsed.data.titulo,
		descripcion: parsed.data.descripcion,
		condicion: parsed.data.condicion as CondicionProducto,
		estado: "en_subasta" as EstadoProducto,
		precio_base: parsed.data.precioBase,
		fotos: [],
	};

	const { data: producto, error: productoError } = await db
		.from("productos")
		.insert(productoPayload)
		.select("id")
		.single();

	if (productoError || !producto) {
		return {
			status: "error",
			message: "No pudimos crear el producto. Intentá de nuevo.",
			fieldErrors: {},
			subastaId: null,
		};
	}

	// Crear subasta
	const ahora = new Date();
	const duracionMs = duracionAMs(parsed.data.duracion as DuracionSubasta);
	const finalizaEn = new Date(ahora.getTime() + duracionMs);

	const subastaPayload: SubastaInsert = {
		producto_id: producto.id,
		vendedor_id: user.id,
		estado: "activa" as EstadoSubasta,
		precio_actual: parsed.data.precioBase,
		incremento_minimo: parsed.data.incrementoMinimo,
		inicia_en: ahora.toISOString(),
		finaliza_en: finalizaEn.toISOString(),
	};

	const { data: subasta, error: subastaError } = await db
		.from("subastas")
		.insert(subastaPayload)
		.select("id")
		.single();

	if (subastaError || !subasta) {
		// Rollback: borrar el producto huérfano
		await db.from("productos").delete().eq("id", producto.id);

		return {
			status: "error",
			message: "No pudimos crear la subasta. Intentá de nuevo.",
			fieldErrors: {},
			subastaId: null,
		};
	}

	return {
		status: "success",
		message: "¡Tu subasta está en vivo!",
		fieldErrors: {},
		subastaId: subasta.id,
	};
}
