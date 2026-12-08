"use client";

import { useActionState, useState } from "react";
import { initialCalificarState } from "@/lib/subastas/action-state";
import { calificarVendedor } from "@/lib/subastas/actions-calificar";

type CalificarFormProps = {
	ordenId: string;
	destinatarioId: string;
	destinatarioNombre: string;
	productoTitulo: string;
};

const STAR_LABELS = ["", "Malo", "Regular", "Bueno", "Muy bueno", "Excelente"];

export function CalificarForm({
	ordenId,
	destinatarioId,
	destinatarioNombre,
	productoTitulo,
}: CalificarFormProps) {
	const [state, formAction, isPending] = useActionState(
		calificarVendedor,
		initialCalificarState,
	);
	const [puntaje, setPuntaje] = useState(0);
	const [hover, setHover] = useState(0);
	const [comentario, setComentario] = useState("");

	// Si ya calificó exitosamente, mostrar confirmación
	if (state?.status === "success") {
		return (
			<div className="rounded-2xl border border-emerald-200/60 bg-emerald-50/50 p-5 text-center">
				<p className="text-3xl">✅</p>
				<p className="mt-2 text-sm font-semibold text-emerald-800">
					{state.message}
				</p>
				<p className="mt-1 text-sm text-emerald-700">
					Tu calificación ayuda a otros compradores a tomar mejores decisiones.
				</p>
			</div>
		);
	}

	const activo = hover || puntaje;

	return (
		<form
			action={formAction}
			className="rounded-2xl border border-black/[0.06] bg-white p-5"
		>
			<input type="hidden" name="ordenId" value={ordenId} />
			<input type="hidden" name="destinatarioId" value={destinatarioId} />
			<input type="hidden" name="puntaje" value={puntaje} />

			<h3 className="text-sm font-bold text-remata-ink">
				Calificá a {destinatarioNombre}
			</h3>
			<p className="mt-1 text-sm text-remata-stone">
				Por la compra de {productoTitulo}
			</p>

			{/* Estrellas */}
			<div className="mt-4 flex flex-col items-center gap-2">
				<div className="flex gap-1" role="radiogroup" aria-label="Puntaje">
					{[1, 2, 3, 4, 5].map((valor) => (
						<button
							key={valor}
							type="button"
							role="radio"
							aria-checked={puntaje === valor}
							aria-label={`${valor} ${valor === 1 ? "estrella" : "estrellas"} — ${STAR_LABELS[valor]}`}
							className={`
                relative flex h-10 w-10 items-center justify-center rounded-lg
                text-xl transition-all duration-200
                ${
									valor <= activo
										? "scale-110 text-remata-accent"
										: "text-remata-secondary hover:text-remata-accent"
								}
                ${isPending ? "pointer-events-none opacity-60" : "cursor-pointer"}
              `}
							onClick={() => setPuntaje(valor)}
							onMouseEnter={() => setHover(valor)}
							onMouseLeave={() => setHover(0)}
						>
							<svg
								viewBox="0 0 24 24"
								fill={valor <= activo ? "currentColor" : "none"}
								stroke="currentColor"
								strokeWidth={valor <= activo ? 0 : 1.5}
								className="h-7 w-7"
							>
								<path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z" />
							</svg>
						</button>
					))}
				</div>
				{activo > 0 && (
					<span className="text-sm font-semibold text-remata-accent">
						{STAR_LABELS[activo]}
					</span>
				)}
			</div>

			{/* Comentario */}
			<div className="mt-4">
				<label
					htmlFor="comentario"
					className="block text-sm font-medium text-remata-stone"
				>
					Comentario{" "}
					<span className="text-remata-secondary">(opcional, max 500)</span>
				</label>
				<textarea
					id="comentario"
					name="comentario"
					rows={3}
					maxLength={500}
					placeholder="Contá cómo fue tu experiencia con este vendedor..."
					value={comentario}
					onChange={(e) => setComentario(e.target.value)}
					disabled={isPending}
					className="mt-1.5 w-full resize-none rounded-xl border border-remata-control-outline bg-remata-canvas/50 px-3 py-2.5 text-sm text-remata-ink placeholder:text-remata-secondary focus:border-remata-accent focus:outline-2 focus:outline-remata-ink focus:outline-offset-2 focus:ring-2 focus:ring-remata-orange/10 disabled:opacity-50"
				/>
				<p className="mt-1 text-right text-xs text-remata-secondary">
					{comentario.length}/500
				</p>
			</div>

			{/* Error */}
			{state?.status === "error" && (
				<div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
					{state.message}
				</div>
			)}

			{/* Submit */}
			<button
				type="submit"
				disabled={isPending || puntaje === 0}
				className="button-primary mt-4 w-full text-sm disabled:cursor-not-allowed disabled:opacity-50"
			>
				{isPending ? "Enviando..." : "Enviar calificación"}
			</button>
		</form>
	);
}
