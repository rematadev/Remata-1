"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { CalificarActionState } from "@/lib/subastas/action-state";
import type { Database } from "@/lib/supabase/types";

type SubastaRow = Database["public"]["Tables"]["subastas"]["Row"];
type CalificacionRow = Database["public"]["Tables"]["calificaciones"]["Row"];
type CalificacionInsert =
	Database["public"]["Tables"]["calificaciones"]["Insert"];

// Supabase-js con 3er genérico resuelve tablas nuevas como `never`.
// Estos helpers tipan las operaciones de calificaciones manualmente.
type CalificacionesQuery = {
	select: (columns: string) => {
		eq: (
			col: string,
			val: string,
		) => {
			eq: (
				col: string,
				val: string,
			) => {
				maybeSingle: () => Promise<{
					data: CalificacionRow | null;
					error: { message: string } | null;
				}>;
			};
		};
	};
	insert: (
		row: CalificacionInsert,
	) => Promise<{ error: { message: string } | null }>;
};

/**
 * Server Action: calificar a un vendedor después de una orden completada.
 */
export async function calificarVendedor(
	_previousState: CalificarActionState,
	formData: FormData,
): Promise<CalificarActionState> {
	const ordenId = formData.get("ordenId");
	const destinatarioId = formData.get("destinatarioId");
	const puntajeRaw = formData.get("puntaje");
	const comentarioRaw = formData.get("comentario");

	// Validar campos requeridos
	if (typeof ordenId !== "string" || !ordenId) {
		return { status: "error", message: "Orden inválida." };
	}

	if (typeof destinatarioId !== "string" || !destinatarioId) {
		return { status: "error", message: "Vendedor inválido." };
	}

	const puntaje = Number(puntajeRaw);
	if (
		isNaN(puntaje) ||
		puntaje < 1 ||
		puntaje > 5 ||
		!Number.isInteger(puntaje)
	) {
		return { status: "error", message: "Seleccioná un puntaje del 1 al 5." };
	}

	const comentario =
		typeof comentarioRaw === "string" && comentarioRaw.trim().length > 0
			? comentarioRaw.trim()
			: null;

	if (comentario && comentario.length > 500) {
		return {
			status: "error",
			message: "El comentario no puede tener más de 500 caracteres.",
		};
	}

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		// Mock mode — simular éxito
		return { status: "success", message: "¡Calificación enviada!" };
	}

	// Obtener usuario actual
	const {
		data: { user },
		error: userError,
	} = await supabase.auth.getUser();

	if (userError || !user) {
		return {
			status: "error",
			message: "Necesitás iniciar sesión para calificar.",
		};
	}

	// No calificarse a uno mismo
	if (user.id === destinatarioId) {
		return { status: "error", message: "No podés calificarte a vos mismo." };
	}

	// Verificar que la subasta existe, está finalizada, y el usuario es el ganador
	const { data: subastaRaw, error: subastaError } = await supabase
		.from("subastas")
		.select("*")
		.eq("id", ordenId)
		.single();

	if (subastaError || !subastaRaw) {
		return { status: "error", message: "No encontramos esa orden." };
	}

	const subasta = subastaRaw as SubastaRow;

	if (subasta.estado !== "finalizada") {
		return {
			status: "error",
			message: "Solo podés calificar órdenes finalizadas.",
		};
	}

	if (subasta.ganador_id !== user.id) {
		return {
			status: "error",
			message: "Solo el comprador puede calificar al vendedor.",
		};
	}

	if (subasta.vendedor_id !== destinatarioId) {
		return {
			status: "error",
			message: "El vendedor no coincide con esta orden.",
		};
	}

	// Acceso tipado a la tabla calificaciones (cast por tipos no regenerados)
	const calificacionesTable = supabase.from(
		"calificaciones",
	) as unknown as CalificacionesQuery;

	// Verificar que no haya calificado ya
	const { data: existente } = await calificacionesTable
		.select("*")
		.eq("orden_id", ordenId)
		.eq("autor_id", user.id)
		.maybeSingle();

	if (existente) {
		return { status: "error", message: "Ya calificaste esta orden." };
	}

	// Insertar calificación
	const { error: insertError } = await calificacionesTable.insert({
		orden_id: ordenId,
		autor_id: user.id,
		destinatario_id: destinatarioId,
		puntaje,
		comentario,
	});

	if (insertError) {
		return {
			status: "error",
			message: "No pudimos guardar tu calificación. Intentá de nuevo.",
		};
	}

	return {
		status: "success",
		message: "¡Calificación enviada! Gracias por tu feedback.",
	};
}
