import type { DatosCuentaFieldErrors } from "@/lib/auth/datos-cuenta-errores";

export type CompletarDatosActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: DatosCuentaFieldErrors;
	/** Where to go next: the target on success, completar-perfil when there is no profile. */
	redirectTo: string | null;
};

export const initialCompletarDatosActionState: CompletarDatosActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	redirectTo: null,
};
