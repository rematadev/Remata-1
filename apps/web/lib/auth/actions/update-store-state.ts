export type UpdateStoreActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: {
		slug?: string[];
	};
};

export const initialUpdateStoreActionState: UpdateStoreActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
};
