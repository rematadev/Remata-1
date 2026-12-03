"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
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

	const phone = toBoliviaE164(parsedPhone.data.phone);
	const { error } = await supabase.auth.signInWithOtp({ phone });

	if (error) {
		return {
			status: "error",
			message:
				"No pudimos enviar el código en este momento. Si el número está bien, inténtalo nuevamente en un rato.",
			fieldErrors: {},
			nextStepHref: null,
			phone: parsedPhone.data.phone,
		};
	}

	return {
		status: "success",
		message: `Te enviamos un código al +591 ${parsedPhone.data.phone}. Revísalo y sigue con la verificación.`,
		fieldErrors: {},
		nextStepHref,
		phone: parsedPhone.data.phone,
	};
}
