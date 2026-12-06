"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Lock } from "lucide-react";
import type { Route } from "next";
import { crearAcceso } from "@/lib/auth/actions/crear-acceso";
import { initialCrearAccesoActionState } from "@/lib/auth/actions/crear-acceso-state";
import { NombreUsuarioField } from "@/app/auth/nombre-usuario-field";

type CrearAccesoFormProps = {
	redirect?: string;
	/** Username already stored for this account (immutable), if any. */
	nombreUsuarioActual: string | null;
};

export function CrearAccesoForm({ redirect, nombreUsuarioActual }: CrearAccesoFormProps) {
	const router = useRouter();
	const [state, formAction, isPending] = useActionState(
		crearAcceso,
		initialCrearAccesoActionState,
	);

	useEffect(() => {
		if (state.status === "success" && state.nextStepHref) {
			router.push(state.nextStepHref as Route);
		}
	}, [state.status, state.nextStepHref, router]);

	// After a password failure the username stays set; only the password is retried.
	const nombreUsuarioFijado = state.nombreUsuarioFijado ?? nombreUsuarioActual;
	const hasFieldErrors = Object.keys(state.fieldErrors).length > 0;

	return (
		<form action={formAction} className="flex flex-col gap-4">
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			{nombreUsuarioFijado ? (
				<div>
					<p className="mb-1.5 block text-xs font-semibold text-remata-ink">Nombre de usuario</p>
					<p className="field-shell flex items-center gap-2 text-remata-ink">
						<AtSign size={16} className="text-remata-stone/60" aria-hidden="true" />
						<span>{nombreUsuarioFijado}</span>
					</p>
					<p className="mt-1.5 text-[11px] text-remata-stone">
						Tu usuario ya quedó guardado. Solo falta tu contraseña.
					</p>
				</div>
			) : (
				<NombreUsuarioField
					autoFocus
					serverErrors={state.fieldErrors.nombreUsuario}
					icon={<AtSign size={18} />}
				/>
			)}

			<CampoContrasena
				id="crear-acceso-password"
				name="password"
				label="Contraseña"
				placeholder="Mínimo 8 caracteres"
				autoFocus={!!nombreUsuarioFijado}
				errors={state.fieldErrors.password}
			/>

			<CampoContrasena
				id="crear-acceso-confirmar"
				name="confirmarPassword"
				label="Confirmar contraseña"
				placeholder="Repetí tu contraseña"
				errors={state.fieldErrors.confirmarPassword}
			/>

			{state.status === "error" && !hasFieldErrors && state.message && (
				<div className="feedback-error" role="alert">
					{state.message}
					{state.nextStepHref && (
						<>
							{" "}
							<a href={state.nextStepHref} className="font-semibold underline">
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
				{isPending ? "Guardando..." : "Guardar y entrar"}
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
