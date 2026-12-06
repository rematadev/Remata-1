"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { checkNombreUsuarioDisponible } from "@/lib/auth/actions/check-nombre-usuario";
import {
	initialNombreUsuarioDisponibilidadState,
	type NombreUsuarioDisponibilidadState,
} from "@/lib/auth/actions/check-nombre-usuario-state";
import { normalizeNombreUsuario } from "@/lib/validations/auth/nombre-usuario";

type NombreUsuarioFieldProps = {
	defaultValue?: string;
	serverErrors?: string[];
	autoFocus?: boolean;
	icon?: ReactNode;
};

/** "nombreUsuario" input with a debounced availability check (signup and completar-perfil). */
export function NombreUsuarioField({
	defaultValue = "",
	serverErrors,
	autoFocus,
	icon,
}: NombreUsuarioFieldProps) {
	const [value, setValue] = useState(defaultValue);
	const [disponibilidad, setDisponibilidad] = useState<NombreUsuarioDisponibilidadState>(
		initialNombreUsuarioDisponibilidadState,
	);
	const [, startTransition] = useTransition();
	// Only the latest check may update the feedback; older responses can resolve later.
	const ultimaConsulta = useRef(0);
	// A server error stays visible until the user edits the value it refers to.
	const [valorConError, setValorConError] = useState<string | null>(
		serverErrors ? defaultValue : null,
	);
	const [erroresPrevios, setErroresPrevios] = useState(serverErrors);

	if (erroresPrevios !== serverErrors) {
		setErroresPrevios(serverErrors);
		setValorConError(serverErrors ? value : null);
	}

	useEffect(() => {
		const normalized = normalizeNombreUsuario(value);
		const consulta = ++ultimaConsulta.current;

		if (normalized.length < 3) {
			setDisponibilidad(initialNombreUsuarioDisponibilidadState);
			return;
		}

		const timeout = setTimeout(() => {
			setDisponibilidad({ status: "checking", message: null, nombreUsuario: normalized });
			startTransition(async () => {
				try {
					const respuesta = await checkNombreUsuarioDisponible({ nombreUsuario: normalized });
					if (consulta === ultimaConsulta.current) {
						setDisponibilidad(respuesta);
					}
				} catch (error) {
					// The server re-checks on submit; just stop the "checking" state.
					console.error("[nombre-usuario] availability check failed", error);
					if (consulta === ultimaConsulta.current) {
						setDisponibilidad(initialNombreUsuarioDisponibilidadState);
					}
				}
			});
		}, 500);

		return () => clearTimeout(timeout);
	}, [value]);

	const showServerError = !!serverErrors && valorConError === value;
	const invalid =
		showServerError || disponibilidad.status === "taken" || disponibilidad.status === "invalid";

	return (
		<div>
			<label htmlFor="nombre-usuario" className="mb-1.5 block text-xs font-semibold text-remata-ink">
				Nombre de usuario
			</label>
			<div className="relative">
				{icon && (
					<span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40">
						{icon}
					</span>
				)}
				<input
					id="nombre-usuario"
					name="nombreUsuario"
					type="text"
					autoComplete="username"
					autoCapitalize="none"
					spellCheck={false}
					autoFocus={autoFocus}
					placeholder="diego_scz"
					maxLength={20}
					value={value}
					onChange={(event) => setValue(event.target.value)}
					aria-invalid={invalid}
					aria-describedby="nombre-usuario-feedback"
					className={`field-shell ${icon ? "pl-10" : ""}`}
				/>
			</div>
			<div id="nombre-usuario-feedback" className="mt-1.5" aria-live="polite">
				{showServerError && serverErrors && <p className="text-xs text-red-600">{serverErrors[0]}</p>}
				{!showServerError && disponibilidad.status === "checking" && (
					<p className="text-xs text-remata-stone">Verificando disponibilidad...</p>
				)}
				{!showServerError && disponibilidad.status === "available" && (
					<p className="text-xs text-emerald-600">✓ @{disponibilidad.nombreUsuario} está disponible</p>
				)}
				{!showServerError &&
					(disponibilidad.status === "taken" ||
						disponibilidad.status === "invalid" ||
						disponibilidad.status === "error") && (
					<p className="text-xs text-red-600">{disponibilidad.message}</p>
				)}
				{!showServerError && disponibilidad.status === "idle" && (
					<p className="text-[11px] text-remata-stone">
						3 a 20 caracteres: letras minúsculas, números o guion bajo.
					</p>
				)}
			</div>
		</div>
	);
}
