export type PublicarActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: Record<string, string[] | undefined>;
	subastaId: string | null;
	codigo?: string;
};

export const initialPublicarActionState: PublicarActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
	subastaId: null,
};
