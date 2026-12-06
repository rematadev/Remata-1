"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AtSign } from "lucide-react";
import type { Route } from "next";
import { solicitarRecuperacion } from "@/lib/auth/actions/solicitar-recuperacion";
import { initialSolicitarRecuperacionActionState } from "@/lib/auth/actions/recuperar-acceso-state";

type RecuperarFormProps = {
	redirect?: string;
};

export function RecuperarForm({ redirect }: RecuperarFormProps) {
	const router = useRouter();
	const [state, formAction, isPending] = useActionState(
		solicitarRecuperacion,
		initialSolicitarRecuperacionActionState,
	);

	useEffect(() => {
		if (state.status === "success" && state.nextStepHref) {
			router.push(state.nextStepHref as Route);
		}
	}, [state.status, state.nextStepHref, router]);

	return (
		<form action={formAction} className="flex flex-col gap-4">
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			<div>
				<label htmlFor="recuperar-usuario" className="mb-1.5 block text-xs font-semibold text-remata-ink">
					Usuario
				</label>
				<div className="relative">
					<AtSign
						className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
						size={18}
					/>
					<input
						id="recuperar-usuario"
						name="usuario"
						type="text"
						autoComplete="username"
						autoCapitalize="none"
						spellCheck={false}
						autoFocus
						required
						maxLength={20}
						placeholder="diego_scz"
						defaultValue={state.usuario}
						className="field-shell pl-10"
					/>
				</div>
			</div>

			{state.status === "error" && state.message && (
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
				{isPending ? "Enviando..." : "Enviar código"}
			</button>
		</form>
	);
}
