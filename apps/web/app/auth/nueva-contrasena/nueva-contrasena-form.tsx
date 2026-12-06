"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { ContrasenaField } from "@/app/auth/contrasena-field";
import { establecerNuevaContrasena } from "@/lib/auth/actions/establecer-nueva-contrasena";
import { initialNuevaContrasenaActionState } from "@/lib/auth/actions/recuperar-acceso-state";

type NuevaContrasenaFormProps = {
	redirect?: string;
};

export function NuevaContrasenaForm({ redirect }: NuevaContrasenaFormProps) {
	const router = useRouter();
	const [state, formAction, isPending] = useActionState(
		establecerNuevaContrasena,
		initialNuevaContrasenaActionState,
	);

	useEffect(() => {
		if (state.status === "success" && state.nextStepHref) {
			router.push(state.nextStepHref as Route);
		}
	}, [state.status, state.nextStepHref, router]);

	const hasFieldErrors = Object.keys(state.fieldErrors).length > 0;

	return (
		<form action={formAction} className="flex flex-col gap-4">
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			<ContrasenaField
				id="nueva-password"
				name="password"
				label="Contraseña nueva"
				placeholder="Ej.: Remata#2026"
				autoFocus
				errors={state.fieldErrors.password}
			/>

			<ContrasenaField
				id="nueva-confirmar"
				name="confirmarPassword"
				label="Confirmar contraseña"
				placeholder="Repetí tu contraseña"
				errors={state.fieldErrors.confirmarPassword}
				sinChecklist
			/>

			{state.status === "error" && !hasFieldErrors && state.message && (
				<div className="feedback-error" role="alert">
					{state.message}
				</div>
			)}

			{state.status === "success" && state.message && (
				<div className="feedback-success">{state.message}</div>
			)}

			<button
				type="submit"
				disabled={isPending}
				className="button-primary mt-1 w-full disabled:opacity-60"
			>
				{isPending ? "Guardando..." : "Guardar contraseña"}
			</button>
		</form>
	);
}
