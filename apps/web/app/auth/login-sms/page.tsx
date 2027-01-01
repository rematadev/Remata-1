"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import type { Route } from "next";
import { initialIniciarSesionActionState } from "@/lib/auth/actions/iniciar-sesion-state";
import { verificarLoginSms, type VerificarLoginSmsActionState } from "@/lib/auth/actions/verificar-login-sms";

export default function LoginSmsPage() {
	const router = useRouter();
	const [estado, verificar, enviando] = useActionState<VerificarLoginSmsActionState, FormData>(
		verificarLoginSms, initialIniciarSesionActionState,
	);
	const tituloAviso = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		if (estado.status === "success" && estado.nextStepHref) {
			if (estado.equipoDiferido) tituloAviso.current?.focus();
			else router.push(estado.nextStepHref as Route);
		}
	}, [estado, router]);

	if (estado.status === "success" && estado.equipoDiferido && estado.nextStepHref) {
		const destino = estado.nextStepHref as Route;
		return (
			<main className="flex min-h-screen items-center justify-center px-4 py-10">
				<div className="auth-surface flex w-full max-w-sm flex-col gap-4 p-6">
					<h1 ref={tituloAviso} tabIndex={-1} aria-describedby="aviso-equipo" className="text-2xl font-bold text-remata-ink">
						Actualizá tu contraseña
					</h1>
					<p id="aviso-equipo" className="text-sm text-remata-stone">{estado.message}</p>
					<button type="button" className="button-primary w-full" onClick={() => router.push(destino)}>
						Continuar para cambiar la contraseña
					</button>
				</div>
			</main>
		);
	}

	return (
		<main className="flex min-h-screen items-center justify-center px-4 py-10">
			<div className="w-full max-w-sm">
				<h1 className="text-center text-2xl font-bold text-remata-ink">Ingresá el código</h1>
				<p className="mt-2 text-center text-sm text-remata-stone">
					Te enviamos un SMS a tu celular registrado. Tenés 5 minutos para completar el ingreso.
				</p>
				<form action={verificar} className="auth-surface mt-6 flex flex-col gap-4 p-6">
					<label htmlFor="codigo" className="text-sm font-semibold text-remata-ink">Código de verificación</label>
					<input id="codigo" name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
						pattern="[0-9]{6}" maxLength={6} required className="field-shell text-center text-xl tracking-widest" />
					{estado.status === "error" && <p role="alert" className="feedback-error">{estado.message}</p>}
					<button type="submit" disabled={enviando} className="button-primary w-full disabled:opacity-60">
						{enviando ? "Verificando…" : "Verificar código"}
					</button>
					<Link href="/auth" className="py-2 text-center text-sm font-semibold text-remata-orange">
						Volver a ingresar con contraseña
					</Link>
				</form>
			</div>
		</main>
	);
}
