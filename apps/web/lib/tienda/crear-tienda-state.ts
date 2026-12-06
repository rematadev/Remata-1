export type CrearTiendaActionState = {
	status: "idle" | "error";
	message: string | null;
	fieldErrors: {
		slug?: string[];
	};
};

export const initialCrearTiendaActionState: CrearTiendaActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
};

export const SLUG_EN_USO_MENSAJE = "Ese nombre de tienda ya está en uso.";
