import type { DatosCuentaFieldErrors } from "@/lib/auth/datos-cuenta-errores";
import type { CompleteProfileActionState } from "@/lib/types/auth";

/**
 * CompleteProfileActionState with the account data fields (S2) instead of
 * fullName, plus the username field (signup username).
 */
export type CompletarPerfilActionState = Omit<
	CompleteProfileActionState,
	"fieldErrors"
> & {
	fieldErrors: Omit<CompleteProfileActionState["fieldErrors"], "fullName"> &
		DatosCuentaFieldErrors & {
			nombreUsuario?: string[];
		};
};

export const initialCompleteProfileActionState: CompletarPerfilActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	redirectTo: null,
};
