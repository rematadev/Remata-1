"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { PujarActionState } from "@/lib/subastas/action-state";
import type { ProcesarPujaResult } from "./types";

export async function pujarEnSubasta(
	_previousState: PujarActionState,
	formData: FormData,
): Promise<PujarActionState> {
	const subastaId = formData.get("subastaId");
	const montoRaw = formData.get("monto");

	if (typeof subastaId !== "string" || !subastaId) {
		return { status: "error", message: "Subasta inválida.", result: null };
	}

	const monto = Number(montoRaw);

	if (isNaN(monto) || monto < 1) {
		return {
			status: "error",
			message: "Ingresá un monto válido.",
			result: null,
		};
	}

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return {
			status: "error",
			message: "No hay conexión con Supabase en este entorno.",
			result: null,
		};
	}

	const {
		data: { user },
		error: userError,
	} = await supabase.auth.getUser();

	if (userError || !user) {
		return {
			status: "error",
			message: "Necesitás iniciar sesión para pujar.",
			result: null,
		};
	}

	// procesar_puja retorna Json — los tipos manuales no infieren Args correctamente.
	// Cast seguro vía unknown porque supabase-js infiere never sin tipos generados.
	// bind: rpc is a class method that reads this.rest.
	const rpcCall = supabase.rpc.bind(supabase) as unknown as (
		fn: string,
		args: Record<string, unknown>,
	) => Promise<{ data: unknown; error: { message: string } | null }>;

	const { data, error } = await rpcCall("procesar_puja", {
		p_subasta_id: subastaId,
		p_comprador_id: user.id,
		p_monto: monto,
	});

	if (error) {
		return {
			status: "error",
			message: "No pudimos procesar tu puja. Intentá de nuevo.",
			result: null,
		};
	}

	const result = data as ProcesarPujaResult;

	if (!result.ok) {
		return {
			status: "error",
			message: result.error ?? "No pudimos procesar tu puja.",
			result,
		};
	}

	return {
		status: "success",
		message: `¡Puja de Bs ${monto} registrada!`,
		result,
	};
}
