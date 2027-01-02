// Server-only by intent: called from the completar-datos and actualizar-datos-cuenta actions.
import {
	mapearErrorDatosCuenta,
	mensajeBloqueo,
	type DatosCuentaFieldErrors,
} from "@/lib/auth/datos-cuenta-errores";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
	datosCuentaDesdeFormData,
	datosCuentaSchema,
} from "@/lib/validations/auth/profile";

type SupabaseServidor = NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>;

export type GuardarDatosCuentaResultado =
	| { tipo: "invalido"; fieldErrors: DatosCuentaFieldErrors }
	| { tipo: "sin-entorno" }
	| { tipo: "sin-sesion" }
	| { tipo: "error-db"; fieldErrors: DatosCuentaFieldErrors | null }
	| { tipo: "sin-perfil" }
	| { tipo: "ok"; supabase: SupabaseServidor; userId: string };

/**
 * Validates the account data of a form (S2) and writes it on the own usuarios
 * row (own-row RLS). Never writes nombre_completo: the database derives it from
 * nombre and apellido.
 */
export async function guardarDatosCuenta(formData: FormData): Promise<GuardarDatosCuentaResultado> {
	const parsed = datosCuentaSchema.safeParse(datosCuentaDesdeFormData(formData));

	if (!parsed.success) {
		return { tipo: "invalido", fieldErrors: parsed.error.flatten().fieldErrors };
	}

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return { tipo: "sin-entorno" };
	}

	const {
		data: { user },
	} = await supabase.auth.getUser();

	if (!user) {
		return { tipo: "sin-sesion" };
	}

	const { data, error } = await supabase
		.schema("public")
		.from("usuarios")
		.update({
			nombre: parsed.data.nombre,
			apellido: parsed.data.apellido,
			email: parsed.data.email,
			ciudad: parsed.data.ciudad,
			zona: parsed.data.zona,
			mostrar_telefono: parsed.data.mostrarTelefono,
		})
		.eq("id", user.id)
		.select("id");

	if (error) {
		const bloqueo = mensajeBloqueo(error);
		if (bloqueo) {
			return { tipo: "error-db", fieldErrors: { nombre: [bloqueo] } };
		}
		return { tipo: "error-db", fieldErrors: mapearErrorDatosCuenta(error.message) };
	}

	// Own-row RLS: no row means the profile was never created.
	if (!data || data.length === 0) {
		return { tipo: "sin-perfil" };
	}

	return { tipo: "ok", supabase, userId: user.id };
}
