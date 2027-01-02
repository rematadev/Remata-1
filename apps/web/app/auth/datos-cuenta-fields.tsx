"use client";

import { useState } from "react";
import type { DatosCuentaFieldErrors } from "@/lib/auth/datos-cuenta-errores";
import { CIUDADES_BOLIVIA } from "@/lib/supabase/types";

export type DatosCuentaValoresIniciales = {
	nombre?: string | null;
	apellido?: string | null;
	email?: string | null;
	ciudad?: string | null;
	zona?: string | null;
	mostrarTelefono?: boolean;
};

type DatosCuentaFieldsProps = {
	valoresIniciales?: DatosCuentaValoresIniciales;
	fieldErrors?: DatosCuentaFieldErrors;
	autoFocus?: boolean;
	/** Por qué no se puede cambiar el nombre; si está, nombre y apellido quedan de solo lectura. */
	nombreBloqueado?: string;
};

type CampoTextoProps = {
	id: string;
	name: string;
	label: string;
	value: string;
	onChange: (value: string) => void;
	errors?: string[];
	type?: "text" | "email";
	autoComplete: string;
	placeholder?: string;
	required?: boolean;
	maxLength?: number;
	autoFocus?: boolean;
	readOnly?: boolean;
	descritoPor?: string;
};

function ErrorCampo({ id, errors }: { id: string; errors?: string[] }) {
	if (!errors?.[0]) {
		return null;
	}

	return (
		<p id={id} className="mt-1.5 text-xs text-red-600">
			{errors[0]}
		</p>
	);
}

function CampoTexto({
	id,
	name,
	label,
	value,
	onChange,
	errors,
	type = "text",
	autoComplete,
	placeholder,
	required = false,
	maxLength,
	autoFocus,
	readOnly,
	descritoPor,
}: CampoTextoProps) {
	const errorId = `${id}-error`;

	return (
		<div>
			<label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-remata-ink">
				{label}
			</label>
			<input
				id={id}
				name={name}
				type={type}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				autoComplete={autoComplete}
				placeholder={placeholder}
				required={required}
				maxLength={maxLength}
				autoFocus={autoFocus}
				aria-invalid={!!errors?.[0]}
				aria-describedby={errors?.[0] ? errorId : descritoPor}
				readOnly={readOnly}
				className="field-shell"
			/>
			<ErrorCampo id={errorId} errors={errors} />
		</div>
	);
}

/**
 * Account data fields (S2): Nombre, Apellido, Email (required), Ciudad and
 * Zona (optional) and the phone visibility checkbox. Controlled, so a failed
 * submit keeps what the user typed.
 */
export function DatosCuentaFields({
	valoresIniciales = {},
	fieldErrors = {},
	autoFocus = false,
	nombreBloqueado,
}: DatosCuentaFieldsProps) {
	const trabado = { readOnly: !!nombreBloqueado, descritoPor: nombreBloqueado ? "nombre-bloqueado" : undefined };
	const [nombre, setNombre] = useState(valoresIniciales.nombre ?? "");
	const [apellido, setApellido] = useState(valoresIniciales.apellido ?? "");
	const [email, setEmail] = useState(valoresIniciales.email ?? "");
	const [ciudad, setCiudad] = useState(valoresIniciales.ciudad ?? "");
	const [zona, setZona] = useState(valoresIniciales.zona ?? "");
	const [mostrarTelefono, setMostrarTelefono] = useState(valoresIniciales.mostrarTelefono ?? false);

	return (
		<>
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<CampoTexto
					id="datos-nombre"
					name="nombre"
					label="Nombre"
					value={nombre}
					onChange={setNombre}
					errors={fieldErrors.nombre}
					autoComplete="given-name"
					placeholder="Juan"
					required
					maxLength={40}
					autoFocus={autoFocus}
					{...trabado}
				/>
				<CampoTexto
					id="datos-apellido"
					name="apellido"
					label="Apellido"
					value={apellido}
					onChange={setApellido}
					errors={fieldErrors.apellido}
					autoComplete="family-name"
					{...trabado}
					placeholder="Pérez"
					required
					maxLength={40}
				/>
			</div>
			{nombreBloqueado && (
				<p id="nombre-bloqueado" className="text-sm font-semibold text-remata-ink">{nombreBloqueado}</p>
			)}

			<CampoTexto
				id="datos-email"
				name="email"
				label="Email"
				type="email"
				value={email}
				onChange={setEmail}
				errors={fieldErrors.email}
				autoComplete="email"
				placeholder="juan@ejemplo.com"
				required
				maxLength={254}
			/>

			<div>
				<label htmlFor="datos-ciudad" className="mb-1.5 block text-xs font-semibold text-remata-ink">
					Ciudad (opcional)
				</label>
				<select
					id="datos-ciudad"
					name="ciudad"
					value={ciudad}
					onChange={(event) => setCiudad(event.target.value)}
					autoComplete="address-level2"
					aria-invalid={!!fieldErrors.ciudad?.[0]}
					aria-describedby={fieldErrors.ciudad?.[0] ? "datos-ciudad-error" : undefined}
					className="field-shell"
				>
					<option value="">Elegí tu ciudad</option>
					{CIUDADES_BOLIVIA.map((opcion) => (
						<option key={opcion} value={opcion}>
							{opcion}
						</option>
					))}
				</select>
				<ErrorCampo id="datos-ciudad-error" errors={fieldErrors.ciudad} />
			</div>

			<CampoTexto
				id="datos-zona"
				name="zona"
				label="Zona (opcional)"
				value={zona}
				onChange={setZona}
				errors={fieldErrors.zona}
				autoComplete="address-level3"
				placeholder="Equipetrol"
				maxLength={60}
			/>

			<div>
				<label className="flex items-start gap-3 rounded-xl border border-black/[0.06] bg-remata-sand/30 p-3 text-sm text-remata-ink">
					<input
						type="checkbox"
						name="mostrarTelefono"
						checked={mostrarTelefono}
						onChange={(event) => setMostrarTelefono(event.target.checked)}
						className="mt-0.5 h-4 w-4 accent-remata-orange"
					/>
					<span>Mostrar mi celular en mi perfil y tienda</span>
				</label>
				<ErrorCampo id="datos-mostrar-telefono-error" errors={fieldErrors.mostrarTelefono} />
			</div>
		</>
	);
}
