export type IniciarSesionActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	nextStepHref: string | null;
	/** Echo of the normalized username so the form keeps it after an error (never the password). */
	usuario: string;
};

export const initialIniciarSesionActionState: IniciarSesionActionState = {
	status: "idle",
	message: null,
	nextStepHref: null,
	usuario: "",
};
