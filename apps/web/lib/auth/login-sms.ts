import { createHash, randomBytes } from "node:crypto";
import type { SupabaseAdminClient } from "@/lib/supabase/admin";
import type { createPendingSupabaseClient } from "@/lib/supabase/pending";
import type { IniciarSesionActionState } from "./actions/iniciar-sesion-state";
import { aprobarSesionLogin } from "./aprobar-sesion-login";
import { buildAuthPath } from "./build-auth-path";
import { marcarContrasenaActualizada } from "./marcar-contrasena-actualizada";
import { isAllowedAuthRedirect, resolveAuthRedirect } from "./resolve-auth-redirect";

export const DESAFIO = "remata-login-desafio";
// Indicio solo para el aviso; no forma parte de la ficha registrada en la base.
export const SUFIJO_EQUIPO_DIFERIDO = ".r";
export const EQUIPO = "remata-login-equipo";
export const ficha = () => randomBytes(32).toString("base64url");
export const hashFicha = (valor: string) => createHash("sha256").update(valor).digest("hex");
export const leerFicha = (valor?: string) => valor && /^[A-Za-z0-9_-]{43}$/.test(valor) ? valor : null;
export const opciones = (maxAge: number) => ({
	httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge,
});

type Pendiente = NonNullable<Awaited<ReturnType<typeof createPendingSupabaseClient>>>;
type Preferencias = { usuario: string; debil: boolean; mantener: boolean; destino?: string };

export async function finalizarIngreso(
	pendiente: Pendiente, admin: SupabaseAdminClient, userId: string,
	{ usuario, debil, mantener, destino }: Preferencias,
): Promise<IniciarSesionActionState> {
	const supabase = pendiente.client;
	const redirectPermitido = destino && isAllowedAuthRedirect(destino) ? destino : undefined;
	const error = (message: string): IniciarSesionActionState => ({ status: "error", message, nextStepHref: null, usuario });
	if (!(await aprobarSesionLogin(supabase, userId))) {
		return error("No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato.");
	}
	// Same profile check as verifyPhoneOtp: no usuarios row → completar-perfil.
	const { data: profile, error: profileError } = await supabase
		.schema("public")
		.from("usuarios")
		.select("id, debe_cambiar_contrasena")
		.eq("id", userId)
		.maybeSingle();

	if (profileError) {
		return error(
			"Ingresaste bien, pero no pudimos revisar si tu perfil ya existe. Intentá otra vez en un rato.",
		);
	}

	pendiente.commit(mantener);
	// El indicador viaja en el desafío; no se guarda la contraseña.
	if (debil) {
		if (profile) {
			const { error: flagError } = await admin
				.from("usuarios")
				.update({ debe_cambiar_contrasena: true })
				.eq("id", userId);

			// Not fatal: the user is still sent to change it right now.
			if (flagError) {
				console.error("[iniciarSesion] no se pudo marcar debe_cambiar_contrasena");
			}
		}

		return {
			status: "success",
			message: "Listo, ingresaste. Por seguridad, actualizá tu contraseña.",
			nextStepHref: buildAuthPath("/auth/actualizar-contrasena", redirectPermitido),
			usuario,
		};
	}

	// L4: the password meets the rule now (e.g. changed through recovery), so a
	// leftover flag would only bounce the user to a change they do not need.
	if (profile?.debe_cambiar_contrasena) {
		const marcado = await marcarContrasenaActualizada(userId);

		// Not fatal: the middleware would send them to actualizar-contrasena.
		if (!marcado.ok) {
			console.error("[iniciarSesion] no se pudo limpiar debe_cambiar_contrasena");
		}
	}

	if (!profile) {
		return {
			status: "success",
			message: "Listo, ingresaste. Falta un paso breve para dejar tu cuenta lista.",
			nextStepHref: buildAuthPath("/auth/completar-perfil", redirectPermitido),
			usuario,
		};
	}

	return {
		status: "success",
		message: "Listo, ingresaste.",
		nextStepHref: resolveAuthRedirect(redirectPermitido),
		usuario,
	};
}
