"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AtSign } from "lucide-react";
import type { Route } from "next";
import { crearAcceso } from "@/lib/auth/actions/crear-acceso";
import { initialCrearAccesoActionState } from "@/lib/auth/actions/crear-acceso-state";
import { ContrasenaField } from "@/app/auth/contrasena-field";
import { NombreUsuarioField } from "@/app/auth/nombre-usuario-field";

type CrearAccesoFormProps = {
	redirect?: string;
	/** Username already stored for this account (immutable), if any. */
	nombreUsuarioActual: string | null;
	nombreUsuarioSugerido?: string;
	altaRestringida?: boolean;
	consultaHref?: string;
};

export function CrearAccesoForm({ redirect, nombreUsuarioActual, nombreUsuarioSugerido, altaRestringida, consultaHref }: CrearAccesoFormProps) {
	const router = useRouter();
	const [state, formAction, isPending] = useActionState<Awaited<ReturnType<typeof crearAcceso>>, FormData>(
		crearAcceso,
		initialCrearAccesoActionState,
	);

	useEffect(() => {
		if (state.status === "success" && state.nextStepHref) {
			router.push(state.nextStepHref as Route);
		}
	}, [state.status, state.nextStepHref, router]);

	// Compatibilidad con cuentas que ya tenían un usuario guardado.
	const nombreUsuarioFijado = state.nombreUsuarioFijado ?? nombreUsuarioActual;
	const hasFieldErrors = Object.keys(state.fieldErrors).length > 0;

	const formulario = (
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
					defaultValue={nombreUsuarioSugerido}
					autoFocus
					serverErrors={state.fieldErrors.nombreUsuario}
					icon={<AtSign size={18} />}
				/>
			)}

			{nombreUsuarioSugerido && <p className="text-xs text-remata-stone">Si te acabás de registrar, podés usar la contraseña que elegiste.</p>}
			<ContrasenaField
				id="crear-acceso-password"
				name="password"
				label="Contraseña"
				placeholder="Ej.: Remata#2026"
				autoFocus={!!nombreUsuarioFijado}
				errors={state.fieldErrors.password}
			/>

			<ContrasenaField
				id="crear-acceso-confirmar"
				name="confirmarPassword"
				label="Confirmar contraseña"
				placeholder="Repetí tu contraseña"
				errors={state.fieldErrors.confirmarPassword}
				sinChecklist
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
				{isPending ? "Guardando..." : altaRestringida ? "Guardar mi acceso" : "Guardar y entrar"}
			</button>
		</form>
	);

	if (!consultaHref || !state.consultarEstado) return formulario;
	return (
		<>
			<div className="mb-4 text-sm text-remata-stone">
				¿Enviaste el alta desde otra pestaña? No vuelvas a guardar la contraseña.{' '}
				<a className="font-semibold underline" href={consultaHref}>Consultar estado del alta</a>
			</div>
			{formulario}
		</>
	);
}
