import type { CompleteProfileActionState } from "@/lib/types/auth";

/** CompleteProfileActionState plus the username field (signup username, S2). */
export type CompletarPerfilActionState = Omit<
	CompleteProfileActionState,
	"fieldErrors"
> & {
	fieldErrors: CompleteProfileActionState["fieldErrors"] & {
		nombreUsuario?: string[];
	};
};

export const initialCompleteProfileActionState: CompletarPerfilActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	redirectTo: null,
};
