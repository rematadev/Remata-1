export type NombreUsuarioDisponibilidadState = {
	status: "idle" | "checking" | "available" | "taken" | "invalid" | "error";
	message: string | null;
	nombreUsuario: string;
};

export const initialNombreUsuarioDisponibilidadState: NombreUsuarioDisponibilidadState =
	{
		status: "idle",
		message: null,
		nombreUsuario: "",
	};
