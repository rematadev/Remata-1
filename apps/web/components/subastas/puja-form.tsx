"use client";

import { useActionState } from "react";
import { initialPujarActionState } from "@/lib/subastas/action-state";
import { pujarEnSubasta } from "@/lib/subastas/actions";
import { formatPrecio } from "@/lib/subastas/format";

type PujaFormProps = {
	subastaId: string;
	precioActual: number;
	incrementoMinimo: number;
};

export function PujaForm({
	subastaId,
	precioActual,
	incrementoMinimo,
}: PujaFormProps) {
	const [state, formAction, isPending] = useActionState(
		pujarEnSubasta,
		initialPujarActionState,
	);
	const montoSugerido = precioActual + incrementoMinimo;

	return (
		<form action={formAction} className="flex flex-col gap-3">
			<input type="hidden" name="subastaId" value={subastaId} />

			<div className="relative">
				<span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-remata-stone">
					Bs
				</span>
				<input
					type="number"
					name="monto"
					defaultValue={montoSugerido}
					min={montoSugerido}
					step={10}
					required
					className="field-shell pl-10 text-right text-lg font-bold tabular-nums"
					placeholder={montoSugerido.toString()}
				/>
			</div>

			<p className="text-[10px] text-remata-stone">
				Mínimo: {formatPrecio(montoSugerido)} (actual{" "}
				{formatPrecio(precioActual)} + {formatPrecio(incrementoMinimo)})
			</p>

			<button
				type="submit"
				disabled={isPending}
				className="button-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
			>
				{isPending ? "Pujando..." : `Pujar ${formatPrecio(montoSugerido)}`}
			</button>

			{state.status === "error" && state.message && (
				<p className="feedback-error text-xs">{state.message}</p>
			)}

			{state.status === "success" && state.message && (
				<p className="feedback-success text-xs">{state.message}</p>
			)}
		</form>
	);
}
