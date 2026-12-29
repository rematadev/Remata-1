"use server";

import type { VerificarCodigoRecuperacionActionState } from "@/lib/auth/actions/recuperar-acceso-state";
import { buildAuthPath } from "@/lib/auth/build-auth-path";
import { consultarTelefonoDeUsuario } from "@/lib/auth/consultar-telefono-de-usuario";
import { isAllowedAuthRedirect } from "@/lib/auth/resolve-auth-redirect";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createRecoveryClient } from "@/lib/supabase/recovery";
import { nombreUsuarioSchema } from "@/lib/validations/auth/nombre-usuario";
import { verificationCodeSchema } from "@/lib/validations/auth/verification";

// One message for unknown username, wrong code and expired code.
const CODIGO_INVALIDO = "El código no es válido o venció. Pedí uno nuevo.";

function texto(formData: FormData, campo: string) {
	const valor = formData.get(campo);
	return typeof valor === "string" ? valor : "";
}

function error(
	message: string,
	fieldErrors: VerificarCodigoRecuperacionActionState["fieldErrors"] = {},
): VerificarCodigoRecuperacionActionState {
	return { status: "error", message, fieldErrors, nextStepHref: null };
}

export async function verificarCodigoRecuperacion(
	_previousState: VerificarCodigoRecuperacionActionState,
	formData: FormData,
): Promise<VerificarCodigoRecuperacionActionState> {
	const redirect = texto(formData, "redirect");
	const codigo = verificationCodeSchema.safeParse({ code: texto(formData, "code") });

	if (!codigo.success) {
		return error("Revisá el código.", {
			code: codigo.error.flatten().fieldErrors.code,
		});
	}

	const usuario = nombreUsuarioSchema.safeParse(texto(formData, "usuario"));

	if (!usuario.success) {
		return error(CODIGO_INVALIDO);
	}

	const supabase = await createRecoveryClient();
	const admin = createAdminSupabaseClient();

	if (!supabase || !admin) {
		return error("La recuperación de contraseña no está disponible en este entorno.");
	}

	// The phone is resolved again here; the client only ever holds the username.
	const busqueda = await consultarTelefonoDeUsuario(admin, usuario.data);

	if (!busqueda.ok) {
		return error("No pudimos revisar el código en este momento. Intentá de nuevo en un rato.");
	}

	if (!busqueda.telefono) {
		return error(CODIGO_INVALIDO);
	}

	const { data, error: otpError } = await supabase.auth.verifyOtp({
		phone: `+${busqueda.telefono}`,
		token: codigo.data.code,
		type: "sms",
	});

	if (otpError || !data.session || !data.user) {
		return error(CODIGO_INVALIDO);
	}

  const cuenta = await admin.rpc('cuenta_habilitada_recuperacion', { p_usuario_id: data.user.id });
  if (cuenta.error || cuenta.data !== true) {
    const bloqueo = !cuenta.error && cuenta.data === false ? 'Tu cuenta está suspendida.' : 'No pudimos verificar tu cuenta. Intentá de nuevo.';
    const cierre = await supabase.auth.signOut({scope:'local'});
    if (cierre.error) console.error('No se pudo cerrar la sesión SMS restringida.');
    return error(bloqueo);
  }

	return {
		status: "success",
		message: "Código confirmado. Elegí tu contraseña nueva.",
		fieldErrors: {},
		nextStepHref: buildAuthPath(
			"/auth/nueva-contrasena",
			isAllowedAuthRedirect(redirect) ? redirect : undefined,
		),
	};
}
