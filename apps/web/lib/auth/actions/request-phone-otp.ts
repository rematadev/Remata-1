"use server";

import { SI_NO_LLEGA } from "@/lib/auth/codigos-sms";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { PhoneOtpActionState } from "@/lib/types/auth";
import {
	boliviaPhoneSchema,
	normalizeBoliviaPhone,
	toBoliviaE164,
} from "@/lib/validations/auth/phone";

export async function requestPhoneOtp(
	_previousState: PhoneOtpActionState,
	formData: FormData,
): Promise<PhoneOtpActionState> {
	const rawPhone = formData.get("phone");
	const redirect = formData.get("redirect");

	const parsedPhone = boliviaPhoneSchema.safeParse({
		phone: typeof rawPhone === "string" ? normalizeBoliviaPhone(rawPhone) : "",
	});

	if (!parsedPhone.success) {
		return {
			status: "error",
			message: "Revisa tu número e inténtalo de nuevo.",
			fieldErrors: parsedPhone.error.flatten().fieldErrors,
			nextStepHref: null,
			phone: null,
		};
	}

	const nextStepSearchParams = new URLSearchParams({
		phone: parsedPhone.data.phone,
	});

	if (typeof redirect === "string" && redirect.length > 0) {
		nextStepSearchParams.set("redirect", redirect);
	}

	const nextStepHref = `/auth/verificar?${nextStepSearchParams.toString()}`;

	const supabase = await createServerSupabaseClient();

	if (!supabase) {
		return {
			status: "error",
			message:
				"Todavía no activamos el envío de código en este entorno. La pantalla ya está lista; falta conectar las credenciales de Supabase.",
			fieldErrors: {},
			nextStepHref: null,
			phone: parsedPhone.data.phone,
		};
	}

	// Respuesta neutra, incluso si no necesita migrar o no se pudo verificar el alta.
	const phone = toBoliviaE164(parsedPhone.data.phone);
	const admin = createAdminSupabaseClient();
	const alta = await admin?.rpc("necesita_alta_sms", { p_telefono: phone.slice(1) });
	if (alta?.data === true && !alta.error) {
		await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
	}

	return {
		status: "success",
		message: `Si el celular tiene una cuenta, te enviamos un código. ${SI_NO_LLEGA}`,
		fieldErrors: {},
		nextStepHref,
		phone: parsedPhone.data.phone,
	};
}
