import type { createServerSupabaseClient } from "@/lib/supabase/server";

type Cliente = NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>;
const NO_VERIFICADA = "No pudimos verificar tu cuenta. Intentá de nuevo.";

export async function comprobarCuentaParaCredenciales(supabase: Cliente): Promise<string | null> {
	try {
		const { data, error } = await supabase.rpc("mi_cuenta_remata_habilitada");
		if (error || typeof data !== "boolean") return NO_VERIFICADA;
		return data ? null : "Tu cuenta está suspendida.";
	} catch {
		return NO_VERIFICADA;
	}
}
