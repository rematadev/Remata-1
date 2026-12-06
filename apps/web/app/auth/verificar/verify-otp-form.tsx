"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { verifyPhoneOtp } from "@/lib/auth/actions/verify-phone-otp";
import { initialVerifyOtpActionState } from "@/lib/auth/actions/verify-phone-otp-state";
import type { Route } from "next";

type VerifyOtpFormProps = {
	phone: string;
	redirect?: string;
	modo?: "registro";
};

export function VerifyOtpForm({ phone, redirect, modo }: VerifyOtpFormProps) {
	const router = useRouter();
	const inputRef = useRef<HTMLInputElement>(null);

	const [state, formAction, isPending] = useActionState(
		verifyPhoneOtp,
		initialVerifyOtpActionState,
	);

	// Auto-redirect on success
	useEffect(() => {
		if (state?.status === "success" && state.redirectTo) {
			router.push(state.redirectTo as Route);
		}
	}, [state?.status, state?.redirectTo, router]);

	// Focus on mount
	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	const codeErrors = state?.fieldErrors?.code;

	return (
		<form action={formAction} className="flex flex-col gap-4">
			{/* Hidden fields */}
			<input type="hidden" name="phone" value={phone} />
			{redirect && <input type="hidden" name="redirect" value={redirect} />}
			{modo && <input type="hidden" name="modo" value={modo} />}

			{/* Campo de código */}
			<div>
				<label
					htmlFor="auth-code"
					className="mb-1.5 block text-xs font-semibold text-remata-ink"
				>
					Código de verificación
				</label>
				<div className="relative">
					<ShieldCheck
						className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
						size={18}
					/>
					<input
						ref={inputRef}
						id="auth-code"
						name="code"
						type="text"
						inputMode="numeric"
						autoComplete="one-time-code"
						placeholder="000000"
						maxLength={6}
						aria-invalid={!!codeErrors}
						aria-describedby={codeErrors ? "code-error" : undefined}
						className="field-shell pl-10 text-center text-lg font-bold tracking-[0.3em] tabular-nums"
					/>
				</div>

				{/* Error de campo */}
				{codeErrors && (
					<p id="code-error" className="mt-1.5 text-xs text-red-600">
						{codeErrors[0]}
					</p>
				)}
			</div>

			{/* Feedback general */}
			{state?.status === "error" && !codeErrors && state.message && (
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
				{isPending ? "Verificando..." : "Verificar código"}
			</button>
		</form>
	);
}
