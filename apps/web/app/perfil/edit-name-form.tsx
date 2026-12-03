"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { updateProfile } from "@/lib/auth/actions/update-profile";
import { initialUpdateProfileActionState } from "@/lib/auth/actions/update-profile-state";

type EditNameFormProps = {
	currentName: string;
};

export function EditNameForm({ currentName }: EditNameFormProps) {
	const [isEditing, setIsEditing] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);

	const [state, formAction, isPending] = useActionState(
		updateProfile,
		initialUpdateProfileActionState,
	);

	// Close edit mode on success
	useEffect(() => {
		if (state?.status === "success") {
			setIsEditing(false);
		}
	}, [state?.status]);

	// Focus on edit
	useEffect(() => {
		if (isEditing) {
			inputRef.current?.focus();
			inputRef.current?.select();
		}
	}, [isEditing]);

	const nameErrors = state?.fieldErrors?.fullName;

	if (!isEditing) {
		return (
			<div className="flex items-center justify-between">
				<span className="text-sm text-remata-ink">{currentName}</span>
				<button
					type="button"
					onClick={() => setIsEditing(true)}
					className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.06] px-3 py-1.5 text-xs font-semibold text-remata-stone transition-all hover:border-remata-orange/30 hover:text-remata-orange"
				>
					<Pencil size={12} />
					Editar
				</button>
			</div>
		);
	}

	return (
		<form action={formAction} className="flex flex-col gap-3">
			<div>
				<input
					ref={inputRef}
					name="fullName"
					type="text"
					defaultValue={currentName}
					maxLength={80}
					aria-invalid={!!nameErrors}
					className="field-shell"
				/>
				{nameErrors && (
					<p className="mt-1 text-xs text-red-600">{nameErrors[0]}</p>
				)}
			</div>

			{state?.status === "error" && !nameErrors && state.message && (
				<div className="feedback-error">{state.message}</div>
			)}

			<div className="flex gap-2">
				<button
					type="submit"
					disabled={isPending}
					className="button-primary px-4 py-2 text-xs disabled:opacity-60"
				>
					{isPending ? "Guardando..." : "Guardar"}
				</button>
				<button
					type="button"
					onClick={() => setIsEditing(false)}
					className="rounded-full border border-black/[0.06] px-4 py-2 text-xs font-semibold text-remata-stone transition-all hover:border-remata-orange/30 hover:text-remata-orange"
				>
					Cancelar
				</button>
			</div>
		</form>
	);
}
