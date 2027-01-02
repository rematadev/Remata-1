"use client";

import { useActionState, useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { DatosCuentaFields } from "@/app/auth/datos-cuenta-fields";
import { actualizarDatosCuenta } from "@/lib/auth/actions/actualizar-datos-cuenta";
import { initialActualizarDatosCuentaActionState } from "@/lib/auth/actions/actualizar-datos-cuenta-state";
import { textoBloqueo } from "@/lib/auth/datos-cuenta-errores";
import type { EstadoVerificacion } from "@/lib/verificacion/estado";

type DatosCuentaSectionProps = {
	datos: {
		nombre: string | null;
		apellido: string | null;
		email: string | null;
		ciudad: string | null;
		zona: string | null;
		mostrarTelefono: boolean;
	};
	verificacion?: EstadoVerificacion;
	nombreBloqueadoHasta?: string;
};

const AVISOS_NOMBRE: Partial<Record<EstadoVerificacion, string>> = {
	verificada: "Si cambiás tu nombre o apellido, perdés el “Verificado” y vas a tener que pedirlo de nuevo.",
	en_revision: "Si cambiás tu nombre o apellido, se cancela tu pedido de verificación.",
};

const botonSecundario =
	"inline-flex items-center gap-1.5 rounded-full border border-black/[0.06] px-3 py-1.5 text-xs font-semibold text-remata-stone transition-all hover:border-remata-orange/30 hover:text-remata-orange";

/** /perfil "Mis datos" (S2, S6): summary of the account data and its edit form. */
export function DatosCuentaSection({ datos, verificacion, nombreBloqueadoHasta }: DatosCuentaSectionProps) {
	const avisoNombre = !nombreBloqueadoHasta && verificacion ? AVISOS_NOMBRE[verificacion] : undefined;
	const [editando, setEditando] = useState(false);
	const [ultimoEstado, formAction, isPending] = useActionState(
		actualizarDatosCuenta,
		initialActualizarDatosCuentaActionState,
	);
	// useActionState keeps the last result forever: remember which result was
	// current when the editor was opened and only show newer ones.
	const [estadoAlAbrir, setEstadoAlAbrir] = useState(ultimoEstado);
	const state =
		ultimoEstado === estadoAlAbrir ? initialActualizarDatosCuentaActionState : ultimoEstado;

	useEffect(() => {
		if (ultimoEstado.status === "success") {
			setEditando(false);
		}
	}, [ultimoEstado]);

	function abrirEditor() {
		setEstadoAlAbrir(ultimoEstado);
		setEditando(true);
	}

	const filas: Array<[string, string]> = [
		["Nombre", datos.nombre ?? "—"],
		["Apellido", datos.apellido ?? "—"],
		["Email", datos.email ?? "—"],
		["Ciudad", datos.ciudad ?? "—"],
		["Zona", datos.zona ?? "—"],
		["Celular público", datos.mostrarTelefono ? "Visible en tu perfil y tienda" : "Oculto"],
	];

	return (
		<section
			aria-labelledby="mis-datos-titulo"
			className="mt-4 rounded-2xl border border-remata-stone/10 bg-white p-5"
		>
			<div className="flex items-start justify-between gap-3">
				<div>
					<h2 id="mis-datos-titulo" className="text-base font-bold text-remata-ink">
						Mis datos
					</h2>
					<p className="mt-0.5 text-xs text-remata-stone">
						Tu nombre y apellido se muestran en tus pujas y tu tienda. El email nunca es público.
					</p>
				</div>
				{!editando && (
					<button type="button" onClick={abrirEditor} className={botonSecundario}>
						<Pencil size={12} />
						Editar
					</button>
				)}
			</div>

			{editando ? (
				<form action={formAction} className="mt-4 flex flex-col gap-4">
					<DatosCuentaFields
						valoresIniciales={{
							nombre: datos.nombre,
							apellido: datos.apellido,
							email: datos.email,
							ciudad: datos.ciudad,
							zona: datos.zona,
							mostrarTelefono: datos.mostrarTelefono,
						}}
						fieldErrors={state.fieldErrors}
						nombreBloqueado={nombreBloqueadoHasta && textoBloqueo("NOMBRE_BLOQUEADO", nombreBloqueadoHasta)}
						autoFocus
					/>

					{state.status === "error" && state.message && (
						<div className="feedback-error" role="alert">
							{state.message}
						</div>
					)}

					{avisoNombre && (
						<p id="aviso-nombre" role="note" className="text-sm font-semibold text-remata-ink">
							{avisoNombre}
						</p>
					)}

					<div className="flex gap-2">
						<button
							type="submit"
							aria-describedby={avisoNombre ? "aviso-nombre" : undefined}
							disabled={isPending}
							className="button-primary px-4 py-2 text-xs disabled:opacity-60"
						>
							{isPending ? "Guardando..." : "Guardar"}
						</button>
						<button type="button" onClick={() => setEditando(false)} className={botonSecundario}>
							Cancelar
						</button>
					</div>
				</form>
			) : (
				<>
					{state.status === "success" && state.message && (
						<div className="feedback-success mt-3" role="status">
							{state.message}
						</div>
					)}
					<dl className="mt-3 flex flex-col divide-y divide-remata-stone/8">
						{filas.map(([etiqueta, valor]) => (
							<div key={etiqueta} className="flex items-center justify-between gap-4 py-2.5">
								<dt className="text-xs text-remata-stone">{etiqueta}</dt>
								<dd className="truncate text-sm font-medium text-remata-ink">{valor}</dd>
							</div>
						))}
					</dl>
				</>
			)}
		</section>
	);
}
