export type SolicitarRecuperacionActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	nextStepHref: string | null;
	/** Normalized username to carry to the code step; never the phone. */
	usuario: string;
};

export const initialSolicitarRecuperacionActionState: SolicitarRecuperacionActionState = {
	status: "idle",
	message: null,
	nextStepHref: null,
	usuario: "",
};

export type VerificarCodigoRecuperacionActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: { code?: string[] };
	nextStepHref: string | null;
};

export const initialVerificarCodigoRecuperacionActionState: VerificarCodigoRecuperacionActionState =
	{
		status: "idle",
		message: null,
		fieldErrors: {},
		nextStepHref: null,
	};

export type NuevaContrasenaActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: { password?: string[]; confirmarPassword?: string[] };
	nextStepHref: string | null;
};

export const initialNuevaContrasenaActionState: NuevaContrasenaActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	nextStepHref: null,
};
