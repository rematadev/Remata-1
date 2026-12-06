"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import type { Route } from "next";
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

			<CampoContrasena
				id="nueva-password"
				name="password"
				label="Contraseña nueva"
				placeholder="Mínimo 8 caracteres"
				autoFocus
				errors={state.fieldErrors.password}
			/>

			<CampoContrasena
				id="nueva-confirmar"
				name="confirmarPassword"
				label="Confirmar contraseña"
				placeholder="Repetí tu contraseña"
				errors={state.fieldErrors.confirmarPassword}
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

type CampoContrasenaProps = {
	id: string;
	name: string;
	label: string;
	placeholder: string;
	autoFocus?: boolean;
	errors?: string[];
};

function CampoContrasena({ id, name, label, placeholder, autoFocus, errors }: CampoContrasenaProps) {
	return (
		<div>
			<label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-remata-ink">
				{label}
			</label>
			<div className="relative">
				<Lock
					className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
					size={18}
				/>
				<input
					id={id}
					name={name}
					type="password"
					autoComplete="new-password"
					autoFocus={autoFocus}
					placeholder={placeholder}
					aria-invalid={!!errors}
					aria-describedby={errors ? `${id}-error` : undefined}
					className="field-shell pl-10"
				/>
			</div>
			{errors && (
				<p id={`${id}-error`} className="mt-1.5 text-xs text-red-600">
					{errors[0]}
				</p>
			)}
		</div>
	);
}
