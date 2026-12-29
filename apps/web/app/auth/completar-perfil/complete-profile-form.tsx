"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AtSign } from "lucide-react";
import { completeProfile } from "@/lib/auth/actions/complete-profile";
import { initialCompleteProfileActionState } from "@/lib/auth/actions/complete-profile-state";
import type { Route } from "next";
import { DatosCuentaFields, type DatosCuentaValoresIniciales } from "@/app/auth/datos-cuenta-fields";
import { NombreUsuarioField } from "@/app/auth/nombre-usuario-field";

type CompleteProfileFormProps = {
	phone: string;
	redirect?: string;
	/** Username from the signup metadata; persisted by the action. */
	nombreUsuarioRegistro?: string | null;
	nombreUsuarioDisponible?: boolean;
	valoresIniciales?: DatosCuentaValoresIniciales;
	altaRestringida?: boolean;
};

export function CompleteProfileForm({
	phone,
	redirect,
	nombreUsuarioRegistro = null,
	nombreUsuarioDisponible = true,
	valoresIniciales,
	altaRestringida = false,
}: CompleteProfileFormProps) {
	const router = useRouter();

	const [state, formAction, isPending] = useActionState(
		completeProfile,
		initialCompleteProfileActionState,
	);

	// Auto-redirect on success
	useEffect(() => {
		if (state?.status === "success" && state.redirectTo) {
			router.push(state.redirectTo as Route);
		}
	}, [state?.status, state?.redirectTo, router]);

	const fieldErrors = state?.fieldErrors ?? {};
	const datosErrors = {
		nombre: fieldErrors.nombre,
		apellido: fieldErrors.apellido,
		email: fieldErrors.email,
		ciudad: fieldErrors.ciudad,
		zona: fieldErrors.zona,
		mostrarTelefono: fieldErrors.mostrarTelefono,
	};
	const hayErrorDeDatos = Object.values(datosErrors).some((errores) => !!errores?.[0]);
	const nombreUsuarioErrors = state?.fieldErrors?.nombreUsuario;
	// Ask for another username only when the signup one was taken meanwhile.
	const pedirNombreUsuario =
		(!!nombreUsuarioRegistro && !nombreUsuarioDisponible) || !!nombreUsuarioErrors;

	return (
		<form action={formAction} className="flex flex-col gap-4">
			{/* Hidden fields */}
			{!altaRestringida && <input type="hidden" name="phone" value={phone} />}
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			{/* Usuario elegido al registrarse */}
			{pedirNombreUsuario ? (
				<div>
					<p className="mb-2 text-xs text-remata-stone">
						{nombreUsuarioRegistro && !nombreUsuarioDisponible
							? `El usuario @${nombreUsuarioRegistro} se ocupó mientras verificabas tu celular. Elegí otro.`
							: "Elegí tu nombre de usuario."}
					</p>
					<NombreUsuarioField
						serverErrors={nombreUsuarioErrors}
						icon={<AtSign size={18} />}
					/>
				</div>
			) : (
				nombreUsuarioRegistro && (
					<p className="rounded-xl bg-remata-sand/30 px-3 py-2 text-xs text-remata-stone">
						Tu usuario:{" "}
						<span className="font-semibold text-remata-ink">@{nombreUsuarioRegistro}</span>
					</p>
				)
			)}

			{/* Datos de la cuenta (S2) */}
			<DatosCuentaFields valoresIniciales={valoresIniciales} fieldErrors={datosErrors} autoFocus={!pedirNombreUsuario} />

			{/* Feedback general */}
			{state?.status === "error" &&
				!hayErrorDeDatos &&
				!nombreUsuarioErrors &&
				state.message && <div className="feedback-error">{state.message}</div>}

			{state?.status === "success" && state.message && (
				<div className="feedback-success">{state.message}</div>
			)}

			{/* Submit */}
			<button
				type="submit"
				disabled={isPending}
				className="button-primary mt-1 w-full disabled:opacity-60"
			>
				{altaRestringida
					? (isPending ? "Guardando..." : "Guardar y continuar")
					: (isPending ? "Creando tu cuenta..." : "Crear mi cuenta")}
			</button>
		</form>
	);
}
