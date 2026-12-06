export type CrearAccesoActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: {
		nombreUsuario?: string[];
		password?: string[];
		confirmarPassword?: string[];
	};
	nextStepHref: string | null;
	/** Username already stored (immutable); the form then asks only for the password. */
	nombreUsuarioFijado: string | null;
};

export const initialCrearAccesoActionState: CrearAccesoActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	nextStepHref: null,
	nombreUsuarioFijado: null,
};
