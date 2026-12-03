import type { ProcesarPujaResult } from "./types";

export type PujarActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	result: ProcesarPujaResult | null;
};

export const initialPujarActionState: PujarActionState = {
	status: "idle",
	message: null,
	result: null,
};

export type CalificarActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
};

export const initialCalificarState: CalificarActionState = {
	status: "idle",
	message: null,
};
