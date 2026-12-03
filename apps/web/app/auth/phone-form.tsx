"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Smartphone } from "lucide-react";
import { requestPhoneOtp } from "@/lib/auth/actions/request-phone-otp";
import { initialPhoneOtpActionState } from "@/lib/auth/actions/request-phone-otp-state";
import type { Route } from "next";

type PhoneFormProps = {
	redirect?: string;
};

export function PhoneForm({ redirect }: PhoneFormProps) {
	const router = useRouter();
	const inputRef = useRef<HTMLInputElement>(null);

	const [state, formAction, isPending] = useActionState(
		requestPhoneOtp,
		initialPhoneOtpActionState,
	);

	// Auto-redirect cuando la action retorna success con nextStepHref
	useEffect(() => {
		if (state?.status === "success" && state.nextStepHref) {
			router.push(state.nextStepHref as Route);
		}
	}, [state?.status, state?.nextStepHref, router]);

	// Focus input on mount
	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	const phoneErrors = state?.fieldErrors?.phone;

	return (
		<form action={formAction} className="flex flex-col gap-4">
			{/* Hidden redirect */}
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			{/* Campo de teléfono */}
			<div>
				<label
					htmlFor="auth-phone"
					className="mb-1.5 block text-xs font-semibold text-remata-ink"
				>
					Celular
				</label>
				<div className="relative">
					<span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-remata-stone">
						+591
					</span>
					<Smartphone
						className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
						size={18}
					/>
					<input
						ref={inputRef}
						id="auth-phone"
						name="phone"
						type="tel"
						inputMode="numeric"
						autoComplete="tel-national"
						placeholder="70012345"
						maxLength={8}
						defaultValue={state?.phone ?? ""}
						aria-invalid={!!phoneErrors}
						aria-describedby={phoneErrors ? "phone-error" : undefined}
						className="field-shell pl-14 pr-10 tabular-nums"
					/>
				</div>

				{/* Error de campo */}
				{phoneErrors && (
					<p id="phone-error" className="mt-1.5 text-xs text-red-600">
						{phoneErrors[0]}
					</p>
				)}
			</div>

			{/* Feedback general */}
			{state?.status === "error" && !phoneErrors && state.message && (
				<div className="feedback-error">{state.message}</div>
			)}

			{state?.status === "success" && state.message && (
				<div className="feedback-success">{state.message}</div>
			)}

			{/* Submit */}
			<button
				type="submit"
				disabled={isPending}
				className="button-primary mt-1 w-full disabled:opacity-60"
			>
				{isPending ? "Enviando código..." : "Enviar código SMS"}
			</button>
		</form>
	);
}
