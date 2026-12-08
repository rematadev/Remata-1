"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
	Package,
	Tag,
	DollarSign,
	Clock,
	FileText,
	Layers,
} from "lucide-react";
import { publicarProducto } from "@/lib/publicar/actions";
import { initialPublicarActionState } from "@/lib/publicar/action-state";
import { CONDICION_LABELS } from "@/lib/subastas/types";
import type { CondicionProducto } from "@/lib/supabase/types";
import type { Route } from "next";

const CATEGORIAS = [
	{ id: "electronica", nombre: "Electrónica", icono: "📱" },
	{ id: "vehiculos", nombre: "Vehículos y motos", icono: "🚗" },
	{ id: "hogar", nombre: "Hogar y muebles", icono: "🛋️" },
	{ id: "ropa", nombre: "Ropa y accesorios", icono: "👕" },
	{ id: "deportes", nombre: "Deportes y aire libre", icono: "⚽" },
	{ id: "herramientas", nombre: "Herramientas", icono: "🔧" },
	{ id: "juguetes", nombre: "Juguetes y niños", icono: "🧸" },
	{ id: "libros", nombre: "Libros y educación", icono: "📚" },
	{ id: "mascotas", nombre: "Mascotas", icono: "🐕" },
	{ id: "otros", nombre: "Otros", icono: "📦" },
] as const;

const CONDICIONES: { value: CondicionProducto; label: string }[] = [
	{ value: "nuevo_con_etiqueta", label: CONDICION_LABELS.nuevo_con_etiqueta },
	{ value: "nuevo_sin_etiqueta", label: CONDICION_LABELS.nuevo_sin_etiqueta },
	{ value: "como_nuevo", label: CONDICION_LABELS.como_nuevo },
	{ value: "buen_estado", label: CONDICION_LABELS.buen_estado },
	{ value: "aceptable", label: CONDICION_LABELS.aceptable },
	{ value: "para_reparar", label: CONDICION_LABELS.para_reparar },
];

const DURACIONES = [
	{ value: "1h", label: "1 hora" },
	{ value: "3h", label: "3 horas" },
	{ value: "6h", label: "6 horas" },
	{ value: "12h", label: "12 horas" },
	{ value: "1d", label: "1 día" },
	{ value: "3d", label: "3 días" },
	{ value: "7d", label: "7 días" },
] as const;

export function PublicarForm() {
	const router = useRouter();

	const [state, formAction, isPending] = useActionState(
		publicarProducto,
		initialPublicarActionState,
	);

	// Redirect on success
	useEffect(() => {
		if (state?.status === "success" && state.subastaId) {
			router.push(`/subastas/${state.subastaId}` as Route);
		}
	}, [state?.status, state?.subastaId, router]);

	const errors = state?.fieldErrors ?? {};

	return (
		<form action={formAction} className="flex flex-col gap-5">
			{/* Título */}
			<div>
				<label
					htmlFor="pub-titulo"
					className="mb-1.5 block text-sm font-semibold text-remata-ink"
				>
					Título del producto
				</label>
				<div className="relative">
					<Package
						className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-secondary"
						size={18}
					/>
					<input
						id="pub-titulo"
						name="titulo"
						type="text"
						placeholder="iPhone 14 Pro Max 256GB"
						maxLength={120}
						aria-invalid={!!errors.titulo}
						className="field-shell pl-10"
					/>
				</div>
				{errors.titulo && (
					<p className="mt-1 text-sm text-red-600">{errors.titulo[0]}</p>
				)}
			</div>

			{/* Descripción */}
			<div>
				<label
					htmlFor="pub-desc"
					className="mb-1.5 block text-sm font-semibold text-remata-ink"
				>
					Descripción
				</label>
				<div className="relative">
					<FileText
						className="pointer-events-none absolute left-3.5 top-3.5 text-remata-secondary"
						size={18}
					/>
					<textarea
						id="pub-desc"
						name="descripcion"
						rows={4}
						placeholder="Describí el estado, lo que incluye, cuánto tiempo de uso tiene..."
						maxLength={2000}
						aria-invalid={!!errors.descripcion}
						className="field-shell resize-none pl-10"
					/>
				</div>
				{errors.descripcion && (
					<p className="mt-1 text-sm text-red-600">{errors.descripcion[0]}</p>
				)}
			</div>

			{/* Categoría + Condición en 2 cols */}
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				{/* Categoría */}
				<div>
					<label
						htmlFor="pub-cat"
						className="mb-1.5 block text-sm font-semibold text-remata-ink"
					>
						Categoría
					</label>
					<div className="relative">
						<Layers
							className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-secondary"
							size={18}
						/>
						<select
							id="pub-cat"
							name="categoriaId"
							aria-invalid={!!errors.categoriaId}
							className="field-shell appearance-none pl-10 pr-8"
							defaultValue=""
						>
							<option value="" disabled>
								Elegir...
							</option>
							{CATEGORIAS.map((cat) => (
								<option key={cat.id} value={cat.id}>
									{cat.icono} {cat.nombre}
								</option>
							))}
						</select>
					</div>
					{errors.categoriaId && (
						<p className="mt-1 text-sm text-red-600">{errors.categoriaId[0]}</p>
					)}
				</div>

				{/* Condición */}
				<div>
					<label
						htmlFor="pub-cond"
						className="mb-1.5 block text-sm font-semibold text-remata-ink"
					>
						Condición
					</label>
					<div className="relative">
						<Tag
							className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-secondary"
							size={18}
						/>
						<select
							id="pub-cond"
							name="condicion"
							aria-invalid={!!errors.condicion}
							className="field-shell appearance-none pl-10 pr-8"
							defaultValue=""
						>
							<option value="" disabled>
								Elegir...
							</option>
							{CONDICIONES.map((cond) => (
								<option key={cond.value} value={cond.value}>
									{cond.label}
								</option>
							))}
						</select>
					</div>
					{errors.condicion && (
						<p className="mt-1 text-sm text-red-600">{errors.condicion[0]}</p>
					)}
				</div>
			</div>

			{/* Precio base + Incremento mínimo */}
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div>
					<label
						htmlFor="pub-precio"
						className="mb-1.5 block text-sm font-semibold text-remata-ink"
					>
						Precio base (Bs)
					</label>
					<div className="relative">
						<DollarSign
							className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-secondary"
							size={18}
						/>
						<input
							id="pub-precio"
							name="precioBase"
							type="number"
							min={1}
							step={1}
							placeholder="150"
							aria-invalid={!!errors.precioBase}
							className="field-shell pl-10 tabular-nums"
						/>
					</div>
					{errors.precioBase && (
						<p className="mt-1 text-sm text-red-600">{errors.precioBase[0]}</p>
					)}
				</div>

				<div>
					<label
						htmlFor="pub-incr"
						className="mb-1.5 block text-sm font-semibold text-remata-ink"
					>
						Incremento mínimo (Bs)
					</label>
					<div className="relative">
						<DollarSign
							className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-secondary"
							size={18}
						/>
						<input
							id="pub-incr"
							name="incrementoMinimo"
							type="number"
							min={10}
							step={10}
							placeholder="10"
							defaultValue="10"
							aria-invalid={!!errors.incrementoMinimo}
							className="field-shell pl-10 tabular-nums"
						/>
					</div>
					{errors.incrementoMinimo && (
						<p className="mt-1 text-sm text-red-600">
							{errors.incrementoMinimo[0]}
						</p>
					)}
				</div>
			</div>

			{/* Duración */}
			<div>
				<label
					htmlFor="pub-dur"
					className="mb-1.5 block text-sm font-semibold text-remata-ink"
				>
					Duración de la subasta
				</label>
				<div className="relative">
					<Clock
						className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-secondary"
						size={18}
					/>
					<select
						id="pub-dur"
						name="duracion"
						aria-invalid={!!errors.duracion}
						className="field-shell appearance-none pl-10 pr-8"
						defaultValue="1d"
					>
						{DURACIONES.map((dur) => (
							<option key={dur.value} value={dur.value}>
								{dur.label}
							</option>
						))}
					</select>
				</div>
				{errors.duracion && (
					<p className="mt-1 text-sm text-red-600">{errors.duracion[0]}</p>
				)}
				<p className="mt-1 text-sm text-remata-secondary">
					El timer se extiende 2 minutos si hay una puja en el último minuto.
				</p>
			</div>

			{/* Feedback general */}
			{state?.status === "error" &&
				Object.keys(errors).length === 0 &&
				state.message && <div className="feedback-error">{state.message}</div>}

			{state?.status === "success" && state.message && (
				<div className="feedback-success">{state.message}</div>
			)}

			{/* Submit */}
			<button
				type="submit"
				disabled={isPending}
				className="button-primary mt-2 w-full disabled:opacity-60"
			>
				{isPending ? "Publicando..." : "Publicar subasta"}
			</button>
		</form>
	);
}
