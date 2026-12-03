import type { CompleteProfileActionState } from "@/lib/types/auth";

export const initialCompleteProfileActionState: CompleteProfileActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	redirectTo: null,
};
