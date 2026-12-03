import type { PhoneOtpActionState } from "@/lib/types/auth";

export const initialPhoneOtpActionState: PhoneOtpActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	nextStepHref: null,
	phone: null,
};
