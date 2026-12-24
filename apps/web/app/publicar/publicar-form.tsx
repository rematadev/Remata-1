"use client";

import { startTransition, useActionState, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
	Package,
	Tag,
	DollarSign,
	Clock,
	FileText,
	Info,
	Layers,
	ListTree,
} from "lucide-react";
import { CATEGORIAS, getSubcategorias } from "@/lib/categorias/catalogo";
import { publicarBorrador, publicarProducto } from "@/lib/publicar/actions";
import { initialPublicarActionState } from "@/lib/publicar/action-state";
import { CONDICION_LABELS } from "@/lib/subastas/types";
import type { Borrador } from "@/lib/publicar/borradores";
import type { CondicionProducto } from "@/lib/supabase/types";
import type { Route } from "next";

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

type BorradorFormulario = Pick<
	Borrador,
	"id" | "titulo" | "descripcion" | "categoriaId" | "subcategoriaId" | "condicion" | "precioBase" | "foto"
>;

export function PublicarForm({ borrador }: { borrador?: BorradorFormulario }) {
	const router = useRouter();

	const [state, formAction, isPending] = useActionState(
		borrador ? publicarBorrador : publicarProducto,
		initialPublicarActionState,
	);

	// Redirect on success
	useEffect(() => {
		if (state?.status === "success" && state.subastaId) {
			router.push(`/subastas/${state.subastaId}` as Route);
		}
	}, [state?.status, state?.subastaId, router]);

	const errors = state?.fieldErrors ?? {};

	// La subcategoría depende de la categoría: cambiar la categoría la limpia.
	const [categoriaId, setCategoriaId] = useState(borrador?.categoriaId ?? "");
	const [subcategoriaId, setSubcategoriaId] = useState(borrador?.subcategoriaId ?? "");
	const subcategorias = getSubcategorias(categoriaId);
	const sinCategoria = subcategorias.length === 0;

	// React vacía el formulario tras la acción; con un producto ya cargado se conserva lo escrito.
	const enviarSinVaciar = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const datos = new FormData(event.currentTarget);
		startTransition(() => formAction(datos));
	};

	return (
		<form
			action={formAction}
			onSubmit={borrador ? enviarSinVaciar : undefined}
			className="flex flex-col gap-5"
		>
			{borrador && (
				<>
					<input type="hidden" name="productoId" value={borrador.id} />
					{borrador.foto && (
						<div className="relative mx-auto aspect-square w-40 overflow-hidden rounded-2xl bg-remata-sand">
							<Image src={borrador.foto} alt={borrador.titulo} fill sizes="160px" className="object-cover" />
						</div>
					)}
				</>
			)}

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
						defaultValue={borrador?.titulo}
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
						defaultValue={borrador?.descripcion}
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

			{/* Categoría + Subcategoría en 2 cols */}
			<div className="flex flex-col gap-3">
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
								value={categoriaId}
								onChange={(event) => {
									setCategoriaId(event.target.value);
									setSubcategoriaId("");
								}}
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

					{/* Subcategoría */}
					<div>
						<label
							htmlFor="pub-subcat"
							className="mb-1.5 block text-sm font-semibold text-remata-ink"
						>
							Subcategoría
						</label>
						<div className="relative">
							<ListTree
								className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-secondary"
								size={18}
							/>
							<select
								id="pub-subcat"
								name="subcategoriaId"
								required
								disabled={sinCategoria}
								aria-invalid={!!errors.subcategoriaId}
								className="field-shell appearance-none pl-10 pr-8 disabled:cursor-not-allowed"
								value={subcategoriaId}
								onChange={(event) => setSubcategoriaId(event.target.value)}
							>
								<option value="" disabled>
									{sinCategoria ? "Elegí primero una categoría" : "Elegir..."}
								</option>
								{subcategorias.map((sub) => (
									<option key={sub.id} value={sub.id}>
										{sub.nombre}
									</option>
								))}
							</select>
						</div>
						{errors.subcategoriaId && (
							<p className="mt-1 text-sm text-red-600">
								{errors.subcategoriaId[0]}
							</p>
						)}
					</div>
				</div>

				<p
					role="note"
					className="flex items-start gap-2 rounded-xl bg-remata-surface-ice px-3.5 py-3 text-sm text-remata-ink"
				>
					<Info className="mt-0.5 shrink-0" size={16} aria-hidden="true" />
					<span>No se permiten animales, plantas ni nada vivo. Autos y motos todavía no.</span>
				</p>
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
						defaultValue={borrador?.condicion ?? ""}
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
							defaultValue={borrador?.precioBase}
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
