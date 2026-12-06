"use client";

import { useState } from "react";
import { Check, Lock } from "lucide-react";
import { estadoReglasContrasena } from "@/lib/validations/auth/password";

type ErroresCampoProps = {
	id: string;
	errors?: string[];
};

/** Every server error for a field, as a list (the password rule can fail several ways at once). */
export function ErroresCampo({ id, errors }: ErroresCampoProps) {
	if (!errors || errors.length === 0) {
		return null;
	}

	return (
		<ul id={id} className="mt-1.5 flex flex-col gap-0.5 text-xs text-red-600">
			{errors.map((mensaje) => (
				<li key={mensaje}>{mensaje}</li>
			))}
		</ul>
	);
}

type ContrasenaFieldProps = {
	id: string;
	name: string;
	label: string;
	placeholder: string;
	autoFocus?: boolean;
	errors?: string[];
	/** Confirmation fields do not repeat the rule checklist. */
	sinChecklist?: boolean;
};

/** New-password input with the live rule checklist and the server errors listed below. */
export function ContrasenaField({
	id,
	name,
	label,
	placeholder,
	autoFocus,
	errors,
	sinChecklist = false,
}: ContrasenaFieldProps) {
	const [valor, setValor] = useState("");
	const conErrores = !!errors && errors.length > 0;
	const errorId = `${id}-error`;
	const checklistId = `${id}-reglas`;
	const describedBy = [conErrores ? errorId : null, sinChecklist ? null : checklistId]
		.filter(Boolean)
		.join(" ");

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
					value={valor}
					onChange={(event) => setValor(event.target.value)}
					aria-invalid={conErrores}
					aria-describedby={describedBy || undefined}
					className="field-shell pl-10"
				/>
			</div>
			<ErroresCampo id={errorId} errors={errors} />
			{!sinChecklist && (
				<ul
					id={checklistId}
					aria-label="Requisitos de la contraseña"
					className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]"
				>
					{estadoReglasContrasena(valor).map((regla) => (
						<li
							key={regla.id}
							data-cumple={String(regla.cumple)}
							className={`flex items-center gap-1 ${regla.cumple ? "text-emerald-700" : "text-remata-stone"}`}
						>
							<Check
								size={12}
								aria-hidden="true"
								className={regla.cumple ? "opacity-100" : "opacity-25"}
							/>
							<span>{regla.etiqueta}</span>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
