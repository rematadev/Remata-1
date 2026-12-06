"use server";

import type { NombreUsuarioDisponibilidadState } from "@/lib/auth/actions/check-nombre-usuario-state";
import { consultarNombreUsuarioDisponible } from "@/lib/auth/consultar-nombre-usuario";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { nombreUsuarioSchema } from "@/lib/validations/auth/nombre-usuario";

/** Public availability check for the signup / profile forms (boolean only). */
export async function checkNombreUsuarioDisponible(input: {
	nombreUsuario: string;
}): Promise<NombreUsuarioDisponibilidadState> {
	const parsed = nombreUsuarioSchema.safeParse(input.nombreUsuario);

	if (!parsed.success) {
		return {
			status: "invalid",
			message: parsed.error.issues[0]?.message ?? "Revisá el usuario.",
			nombreUsuario: "",
		};
	}

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return {
			status: "error",
			message: "No pudimos revisar la disponibilidad en este entorno.",
			nombreUsuario: parsed.data,
		};
	}

	const disponible = await consultarNombreUsuarioDisponible(supabase, parsed.data);

	if (disponible === null) {
		return {
			status: "error",
			message: "No pudimos revisar la disponibilidad en este momento.",
			nombreUsuario: parsed.data,
		};
	}

	return disponible
		? { status: "available", message: "Disponible.", nombreUsuario: parsed.data }
		: {
				status: "taken",
				message: "Ese usuario ya está en uso.",
				nombreUsuario: parsed.data,
			};
}
