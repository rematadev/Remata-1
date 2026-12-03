import type { VerifyOtpActionState } from "@/lib/types/auth";

export const initialVerifyOtpActionState: VerifyOtpActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	redirectTo: null,
	requiresProfileCompletion: false,
};
