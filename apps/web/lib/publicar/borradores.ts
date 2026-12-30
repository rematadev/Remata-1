import "server-only";
import { createServerSupabaseClient, type SupabasePublicClient } from "@/lib/supabase/server";
import type { CondicionProducto } from "@/lib/supabase/types";

export type Borrador = {
	id: string;
	titulo: string;
	descripcion: string;
	categoriaId: string;
	subcategoriaId: string;
	condicion: CondicionProducto;
	precioBase: number;
	moneda: string;
	/** En orden: la primera es la portada. */
	fotos: string[];
	/** En un live en preparación o al aire: todavía no se puede subastar. */
	enLive: boolean;
	/** Desde el día 6 sin actividad: cuándo se archiva. */
	seArchivaEn?: string;
};

export type ResultadoBorradores = { tipo: "ok"; borradores: Borrador[] } | { tipo: "error" };
export type ResultadoBorrador =
	| { tipo: "ok"; borrador: Borrador }
	| { tipo: "no_disponible"; mensaje: string }
	| { tipo: "error" };

const COLUMNAS =
	"id, titulo, descripcion, categoria_id, subcategoria_id, condicion, precio_base, moneda, estado, fotos, actividad_en";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIA_MS = 86_400_000;
const NO_ENCONTRADO = "No encontramos ese producto entre los tuyos.";

const MOCK_BORRADORES: Borrador[] = [
	{
		id: "00000000-0000-4000-8000-00000000b001",
		titulo: "Licuadora de vaso de vidrio",
		descripcion: "",
		categoriaId: "otros",
		subcategoriaId: "otros-otros",
		condicion: "buen_estado",
		precioBase: 120,
		moneda: "BOB",
		fotos: ["https://picsum.photos/seed/licuadora/400/400"],
		enLive: false,
	},
	{
		id: "00000000-0000-4000-8000-00000000b002",
		titulo: "Mochila de viaje",
		descripcion: "",
		categoriaId: "otros",
		subcategoriaId: "otros-otros",
		condicion: "como_nuevo",
		precioBase: 90,
		moneda: "BOB",
		fotos: [],
		enLive: true,
	},
];

/** null: producción sin Supabase. Nunca datos de muestra ahí. */
function muestra(): Borrador[] | null {
	return process.env.NODE_ENV === "production" ? null : MOCK_BORRADORES;
}

type Fila = {
	id: string;
	titulo: string;
	descripcion: string;
	categoria_id: string;
	subcategoria_id: string;
	condicion: CondicionProducto;
	precio_base: number | string;
	moneda: string;
	estado: string;
	fotos: unknown;
	actividad_en?: string;
};

function fallo(tabla: string, error: { code?: string }): null {
	console.error(`borradores: no se pudo leer ${tabla}`, error.code);
	return null;
}

function aBorrador(fila: Fila, enLive: boolean): Borrador {
	return {
		id: fila.id,
		titulo: fila.titulo,
		descripcion: fila.descripcion,
		categoriaId: fila.categoria_id,
		subcategoriaId: fila.subcategoria_id,
		condicion: fila.condicion,
		precioBase: Number(fila.precio_base),
		moneda: fila.moneda,
		fotos: Array.isArray(fila.fotos) ? fila.fotos.filter((f): f is string => typeof f === "string") : [],
		enLive,
		...avisoArchivo(fila.actividad_en, enLive),
	};
}

function avisoArchivo(actividadEn: string | undefined, enLive: boolean) {
	if (enLive || !actividadEn) return {};
	const desde = Date.parse(actividadEn);
	return Date.now() - desde >= 6 * DIA_MS ? { seArchivaEn: new Date(desde + 7 * DIA_MS).toISOString() } : {};
}

/** Ids que ya tuvieron subasta y los que están en un live abierto; null si falla una lectura. */
async function usos(db: SupabasePublicClient, userId: string, ids: string[]) {
	const [subastas, lives] = await Promise.all([
		db.from("subastas").select("producto_id").in("producto_id", ids),
		db.from("lives").select("id").eq("vendedor_id", userId).in("estado", ["preparando", "en_vivo"]),
	]);
	if (subastas.error) return fallo("subastas", subastas.error);
	if (lives.error) return fallo("lives", lives.error);

	const abiertos = (lives.data as { id: string }[]).map((l) => l.id);
	let enLive: { producto_id: string }[] = [];
	if (abiertos.length > 0) {
		const items = await db
			.from("live_productos")
			.select("producto_id")
			.in("live_id", abiertos)
			.in("producto_id", ids);
		if (items.error) return fallo("live_productos", items.error);
		enLive = items.data;
	}
	return {
		subastados: new Set((subastas.data as { producto_id: string }[]).map((s) => s.producto_id)),
		enLive: new Set(enLive.map((i) => i.producto_id)),
	};
}

export async function getBorradores(userId: string): Promise<ResultadoBorradores> {
	const db = await createServerSupabaseClient();
	if (!db) {
		const borradores = muestra();
		return borradores ? { tipo: "ok", borradores } : { tipo: "error" };
	}

	const productos = await db
		.from("productos")
		.select(COLUMNAS)
		.eq("vendedor_id", userId)
		.eq("estado", "borrador")
		.order("created_at", { ascending: false });
	if (productos.error) {
		fallo("productos", productos.error);
		return { tipo: "error" };
	}
	const filas = productos.data as Fila[];
	if (filas.length === 0) return { tipo: "ok", borradores: [] };

	const uso = await usos(db, userId, filas.map((f) => f.id));
	if (!uso) return { tipo: "error" };
	return {
		tipo: "ok",
		borradores: filas
			.filter((f) => !uso.subastados.has(f.id))
			.map((f) => aBorrador(f, uso.enLive.has(f.id))),
	};
}

export async function getBorrador(userId: string, productoId: string): Promise<ResultadoBorrador> {
	const no = (mensaje: string): ResultadoBorrador => ({ tipo: "no_disponible", mensaje });
	const db = await createServerSupabaseClient();
	if (!db) {
		const borradores = muestra();
		if (!borradores) return { tipo: "error" };
		const borrador = borradores.find((b) => b.id === productoId && !b.enLive);
		return borrador ? { tipo: "ok", borrador } : no(NO_ENCONTRADO);
	}
	// Un id mal formado haría fallar la consulta y parecería un error nuestro.
	if (!UUID.test(productoId)) return no(NO_ENCONTRADO);

	const producto = await db
		.from("productos")
		.select(COLUMNAS)
		.eq("id", productoId)
		.eq("vendedor_id", userId)
		.maybeSingle();
	if (producto.error) {
		fallo("productos", producto.error);
		return { tipo: "error" };
	}
	const fila = producto.data as Fila | null;
	if (!fila) return no(NO_ENCONTRADO);

	const uso = await usos(db, userId, [fila.id]);
	if (!uso) return { tipo: "error" };
	if (uso.subastados.has(fila.id)) return no("Este producto ya tuvo una subasta.");
	if (fila.estado === "reservado") return no("El producto está reservado en un live.");
	if (fila.estado === "vendido" || fila.estado === "vendido_externamente") {
		return no("Este producto ya se vendió.");
	}
	if (fila.estado !== "borrador") return no("Este producto ya no se puede publicar.");
	if (uso.enLive.has(fila.id)) {
		return no("El producto está en un live. Podés subastarlo cuando termine.");
	}
	return { tipo: "ok", borrador: aBorrador(fila, false) };
}
