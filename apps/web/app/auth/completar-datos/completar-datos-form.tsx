"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { completarDatos } from "@/lib/auth/actions/completar-datos";
import { initialCompletarDatosActionState } from "@/lib/auth/actions/completar-datos-state";
import {
	DatosCuentaFields,
	type DatosCuentaValoresIniciales,
} from "@/app/auth/datos-cuenta-fields";

type CompletarDatosFormProps = {
	redirect?: string;
	valoresIniciales: DatosCuentaValoresIniciales;
};

export function CompletarDatosForm({ redirect, valoresIniciales }: CompletarDatosFormProps) {
	const router = useRouter();
	const [state, formAction, isPending] = useActionState(
		completarDatos,
		initialCompletarDatosActionState,
	);

	useEffect(() => {
		if (state.status === "success" && state.redirectTo) {
			router.push(state.redirectTo as Route);
		}
	}, [state.status, state.redirectTo, router]);

	const hasFieldErrors = Object.values(state.fieldErrors).some((errores) => !!errores?.[0]);

	return (
		<form action={formAction} className="flex flex-col gap-4">
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			<DatosCuentaFields valoresIniciales={valoresIniciales} fieldErrors={state.fieldErrors} autoFocus />

			{state.status === "error" && !hasFieldErrors && state.message && (
				<div className="feedback-error" role="alert">
					{state.message}
					{state.redirectTo && (
						<>
							{" "}
							<a href={state.redirectTo} className="font-semibold underline">
								Continuar
							</a>
						</>
					)}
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
				{isPending ? "Guardando..." : "Guardar y seguir"}
			</button>
		</form>
	);
}
