export type UpdateProfileActionState = {
	status: "idle" | "error" | "success";
	message: string | null;
	fieldErrors: { fullName?: string[] };
};

export const initialUpdateProfileActionState: UpdateProfileActionState = {
	status: "idle",
	message: null,
	fieldErrors: {},
};
