"use client";

import { useActionState, useEffect, useState, type FormEvent } from "react";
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
	const [monto, setMonto] = useState(String(montoSugerido));
	const [errorLocal, setErrorLocal] = useState<string | null>(null);

	// The live price can rise while the form is open: never leave a stale amount
	// below the new minimum.
	useEffect(() => {
		setMonto((actual) => {
			const valor = Number(actual);
			return actual === "" || Number.isNaN(valor) || valor < montoSugerido
				? String(montoSugerido)
				: actual;
		});
	}, [montoSugerido]);

	const montoNumero = Number(monto);
	const montoValido = monto !== "" && !Number.isNaN(montoNumero) && montoNumero >= montoSugerido;

	function validarAntesDeEnviar(event: FormEvent<HTMLFormElement>) {
		if (!montoValido) {
			event.preventDefault();
			setErrorLocal(`Tu puja tiene que ser de al menos ${formatPrecio(montoSugerido)}.`);
			return;
		}
		setErrorLocal(null);
	}

	return (
		<form
			action={formAction}
			onSubmit={validarAntesDeEnviar}
			noValidate
			className="flex flex-col gap-3"
		>
			<input type="hidden" name="subastaId" value={subastaId} />

			<div className="relative">
				<span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-remata-stone">
					Bs
				</span>
				<input
					type="number"
					name="monto"
					value={monto}
					onChange={(event) => {
						setMonto(event.target.value);
						setErrorLocal(null);
					}}
					min={montoSugerido}
					step={10}
					required
					inputMode="numeric"
					aria-invalid={errorLocal !== null}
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
				{isPending
					? "Pujando..."
					: `Pujar ${formatPrecio(montoValido ? montoNumero : montoSugerido)}`}
			</button>

			{errorLocal && <p className="feedback-error text-xs">{errorLocal}</p>}

			{!errorLocal && state.status === "error" && state.message && (
				<p className="feedback-error text-xs">{state.message}</p>
			)}

			{state.status === "success" && state.message && (
				<p className="feedback-success text-xs">{state.message}</p>
			)}
		</form>
	);
}
