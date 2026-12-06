"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Smartphone } from "lucide-react";
import type { Route } from "next";
import { registrarCuenta } from "@/lib/auth/actions/registrar-cuenta";
import { initialRegistroActionState } from "@/lib/auth/actions/registrar-cuenta-state";
import { ContrasenaField } from "@/app/auth/contrasena-field";
import { NombreUsuarioField } from "@/app/auth/nombre-usuario-field";

type RegistroFormProps = {
	redirect?: string;
};

export function RegistroForm({ redirect }: RegistroFormProps) {
	const router = useRouter();
	const [state, formAction, isPending] = useActionState(
		registrarCuenta,
		initialRegistroActionState,
	);

	useEffect(() => {
		if (state.status === "success" && state.nextStepHref) {
			router.push(state.nextStepHref as Route);
		}
	}, [state.status, state.nextStepHref, router]);

	const phoneErrors = state.fieldErrors.phone;
	const passwordErrors = state.fieldErrors.password;
	const confirmarErrors = state.fieldErrors.confirmarPassword;
	const hasFieldErrors = Object.keys(state.fieldErrors).length > 0;

	return (
		<form action={formAction} className="flex flex-col gap-4">
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			<NombreUsuarioField
				autoFocus
				defaultValue={state.values?.nombreUsuario ?? ""}
				serverErrors={state.fieldErrors.nombreUsuario}
				icon={<AtSign size={18} />}
			/>

			<div>
				<label htmlFor="registro-phone" className="mb-1.5 block text-xs font-semibold text-remata-ink">
					Celular
				</label>
				<div className="relative">
					<span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-remata-stone">
						+591
					</span>
					<Smartphone
						className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
						size={18}
					/>
					<input
						id="registro-phone"
						name="phone"
						type="tel"
						inputMode="numeric"
						autoComplete="tel-national"
						placeholder="70012345"
						maxLength={8}
						defaultValue={state.values?.phone ?? ""}
						aria-invalid={!!phoneErrors}
						aria-describedby={phoneErrors ? "registro-phone-error" : undefined}
						className="field-shell pl-14 pr-10 tabular-nums"
					/>
				</div>
				{phoneErrors && (
					<p id="registro-phone-error" className="mt-1.5 text-xs text-red-600">
						{phoneErrors[0]}
					</p>
				)}
			</div>

			<ContrasenaField
				id="registro-password"
				name="password"
				label="Contraseña"
				placeholder="Ej.: Remata#2026"
				errors={passwordErrors}
			/>

			<ContrasenaField
				id="registro-confirmar"
				name="confirmarPassword"
				label="Confirmar contraseña"
				placeholder="Repetí tu contraseña"
				errors={confirmarErrors}
				sinChecklist
			/>

			{state.status === "error" && !hasFieldErrors && state.message && (
				<div className="feedback-error">{state.message}</div>
			)}

			{state.status === "success" && state.message && (
				<div className="feedback-success">{state.message}</div>
			)}

			<button
				type="submit"
				disabled={isPending}
				className="button-primary mt-1 w-full disabled:opacity-60"
			>
				{isPending ? "Creando tu cuenta..." : "Crear cuenta"}
			</button>
		</form>
	);
}
