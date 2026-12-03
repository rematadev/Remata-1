export type UpdateStoreActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: {
		slug?: string[];
		fullName?: string[];
	};
};

export const initialUpdateStoreActionState: UpdateStoreActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
};
