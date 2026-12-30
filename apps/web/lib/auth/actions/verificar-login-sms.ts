"use server";

import { cookies } from "next/headers";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createPendingSupabaseClient } from "@/lib/supabase/pending";
import { verificationCodeSchema } from "@/lib/validations/auth/verification";
import { DESAFIO, EQUIPO, ficha, finalizarIngreso, hashFicha, leerFicha, opciones, SUFIJO_EQUIPO_DIFERIDO } from "../login-sms";
import type { IniciarSesionActionState } from "./iniciar-sesion-state";

export type VerificarLoginSmsActionState = IniciarSesionActionState & { equipoDiferido?: true };

const invalido: IniciarSesionActionState = {
	status: "error", nextStepHref: null, usuario: "",
	message: "El código no es válido o venció. Volvé a iniciar sesión.",
};

export async function verificarLoginSms(
	_previousState: IniciarSesionActionState,
	formData: FormData,
): Promise<VerificarLoginSmsActionState> {
	const codigo = verificationCodeSchema.safeParse({ code: formData.get("code") });
	const jar = await cookies();
	const valorDesafio = jar.get(DESAFIO)?.value;
	const avisoSolicitado = valorDesafio?.endsWith(SUFIJO_EQUIPO_DIFERIDO);
	const desafio = leerFicha(avisoSolicitado ? valorDesafio?.slice(0, -SUFIJO_EQUIPO_DIFERIDO.length) : valorDesafio);
	if (!desafio || !codigo.success) return invalido;
	const admin = createAdminSupabaseClient();
	const pendiente = await createPendingSupabaseClient();
	if (!admin || !pendiente) return invalido;

	const p_desafio = hashFicha(desafio);
	const consulta = await admin.rpc("consultar_desafio_login", { p_desafio });
	const registro = consulta.data?.[0];
	if (consulta.error || !registro) return invalido;
	const { data, error } = await pendiente.client.auth.verifyOtp({
		phone: `+${registro.telefono}`, token: codigo.data.code, type: "sms",
	});
	if (error || !data.session || data.user?.id !== registro.usuario_id) return invalido;

	const equipo = ficha();
	const consumo = await admin.rpc("consumir_desafio_login", {
		p_desafio, p_usuario_id: registro.usuario_id, p_equipo: hashFicha(equipo),
	});
	jar.set(DESAFIO, "", opciones(0));
	const preferencias = consumo.data?.[0];
	if (consumo.error || !preferencias) return invalido;
	const estado = await finalizarIngreso(pendiente, admin, registro.usuario_id, { ...preferencias, usuario: "" });
	if (estado.status === "success" && preferencias.recordar && !preferencias.debil) {
		jar.set(EQUIPO, equipo, opciones(30 * 86400));
	}
	if (estado.status === "success" && preferencias.debil && !preferencias.recordar && avisoSolicitado) {
		return {
			...estado, equipoDiferido: true,
			message: "Este equipo todavía no quedó recordado. Después de actualizar tu contraseña, en tu próximo inicio de sesión volvé a marcar «Recordar este equipo por 30 días» y verificá el código SMS otra vez.",
		};
	}
	return estado;
}
