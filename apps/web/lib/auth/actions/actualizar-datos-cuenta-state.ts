import type { DatosCuentaFieldErrors } from "@/lib/auth/datos-cuenta-errores";

export type ActualizarDatosCuentaActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: DatosCuentaFieldErrors;
};

export const initialActualizarDatosCuentaActionState: ActualizarDatosCuentaActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
};
