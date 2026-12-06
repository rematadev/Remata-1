"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import type { Route } from "next";
import {
	initialSolicitarRecuperacionActionState,
	initialVerificarCodigoRecuperacionActionState,
} from "@/lib/auth/actions/recuperar-acceso-state";
import { solicitarRecuperacion } from "@/lib/auth/actions/solicitar-recuperacion";
import { verificarCodigoRecuperacion } from "@/lib/auth/actions/verificar-codigo-recuperacion";

type CodigoFormProps = {
	usuario: string;
	redirect?: string;
};

export function CodigoRecuperacionForm({ usuario, redirect }: CodigoFormProps) {
	const router = useRouter();
	const [state, formAction, isPending] = useActionState(
		verificarCodigoRecuperacion,
		initialVerificarCodigoRecuperacionActionState,
	);

	useEffect(() => {
		if (state.status === "success" && state.nextStepHref) {
			router.push(state.nextStepHref as Route);
		}
	}, [state.status, state.nextStepHref, router]);

	const codeErrors = state.fieldErrors.code;

	return (
		<form action={formAction} className="flex flex-col gap-4">
			<input type="hidden" name="usuario" value={usuario} />
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			<div>
				<label htmlFor="recuperar-code" className="mb-1.5 block text-xs font-semibold text-remata-ink">
					Código de verificación
				</label>
				<div className="relative">
					<ShieldCheck
						className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
						size={18}
					/>
					<input
						id="recuperar-code"
						name="code"
						type="text"
						inputMode="numeric"
						autoComplete="one-time-code"
						autoFocus
						placeholder="000000"
						maxLength={6}
						aria-invalid={!!codeErrors}
						aria-describedby={codeErrors ? "recuperar-code-error" : undefined}
						className="field-shell pl-10 text-center text-lg font-bold tracking-[0.3em] tabular-nums"
					/>
				</div>
				{codeErrors && (
					<p id="recuperar-code-error" className="mt-1.5 text-xs text-red-600">
						{codeErrors[0]}
					</p>
				)}
			</div>

			{state.status === "error" && !codeErrors && state.message && (
				<div className="feedback-error" role="alert">
					{state.message}
				</div>
			)}

			{state.status === "success" && state.message && (
				<div className="feedback-success">{state.message}</div>
			)}

			<button
				type="submit"
				disabled={isPending}
				className="button-primary mt-1 w-full disabled:opacity-60"
			>
				{isPending ? "Verificando..." : "Verificar código"}
			</button>
		</form>
	);
}

/** Calls solicitarRecuperacion again; it stays on this step and shows the same generic answer. */
export function ReenviarCodigoForm({ usuario, redirect }: CodigoFormProps) {
	const [state, formAction, isPending] = useActionState(
		solicitarRecuperacion,
		initialSolicitarRecuperacionActionState,
	);

	return (
		<form action={formAction} className="flex flex-col items-center gap-2">
			<input type="hidden" name="usuario" value={usuario} />
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			<button
				type="submit"
				disabled={isPending}
				className="text-xs font-semibold text-remata-orange hover:underline disabled:opacity-60"
			>
				{isPending ? "Reenviando..." : "Reenviar código"}
			</button>

			{state.status === "error" && state.message && (
				<p className="text-xs text-red-600" role="alert">
					{state.message}
				</p>
			)}
			{state.status === "success" && state.message && (
				<p className="text-xs text-remata-stone">{state.message}</p>
			)}
		</form>
	);
}
