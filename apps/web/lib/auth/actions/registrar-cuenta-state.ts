export type RegistroActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: {
		nombreUsuario?: string[];
		phone?: string[];
		password?: string[];
		confirmarPassword?: string[];
	};
	nextStepHref: string | null;
	/** Echo of the non-secret fields so the form keeps them after an error. */
	values: { nombreUsuario: string; phone: string } | null;
};

export const initialRegistroActionState: RegistroActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	nextStepHref: null,
	values: null,
};
