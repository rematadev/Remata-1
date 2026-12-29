"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Eye, EyeOff, Lock } from "lucide-react";
import type { Route } from "next";
import { iniciarSesion } from "@/lib/auth/actions/iniciar-sesion";
import { initialIniciarSesionActionState } from "@/lib/auth/actions/iniciar-sesion-state";
import { buildAuthPath } from "@/lib/auth/build-auth-path";

type LoginFormProps = {
	redirect?: string;
};

export function LoginForm({ redirect }: LoginFormProps) {
	const router = useRouter();
	const [mostrarPassword, setMostrarPassword] = useState(false);
	const [recordar, setRecordar] = useState(false);
	const [mantener, setMantener] = useState(false);
	const [state, formAction, isPending] = useActionState(
		iniciarSesion,
		initialIniciarSesionActionState,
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
				<label htmlFor="login-usuario" className="mb-1.5 block text-xs font-semibold text-remata-ink">
					Usuario
				</label>
				<div className="relative">
					<AtSign
						className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
						size={18}
					/>
					<input
						id="login-usuario"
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

			<div>
				<div className="mb-1.5 flex items-center justify-between">
					<label htmlFor="login-password" className="block text-xs font-semibold text-remata-ink">
						Contraseña
					</label>
					<a
						href={buildAuthPath("/auth/recuperar", redirect)}
						className="text-xs font-semibold text-remata-orange hover:underline"
					>
						¿Olvidaste tu contraseña?
					</a>
				</div>
				<div className="relative">
					<Lock
						className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
						size={18}
					/>
					<input
						id="login-password"
						name="password"
						type={mostrarPassword ? "text" : "password"}
						autoComplete="current-password"
						required
						className="field-shell pl-10 pr-11"
					/>
					<button
						type="button"
						onClick={() => setMostrarPassword((valor) => !valor)}
						aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
						className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-remata-stone hover:text-remata-ink"
					>
						{mostrarPassword ? <EyeOff size={18} /> : <Eye size={18} />}
					</button>
				</div>
			</div>

			{/* React reinicia el formulario tras la respuesta: conserva las preferencias, no la contraseña. */}
			<div className="flex flex-col gap-2">
				<div className="relative pl-7">
					<input
						id="login-recordar"
						name="recordar"
						type="checkbox"
						value="on"
						defaultChecked={recordar}
						onChange={(event) => setRecordar(event.currentTarget.checked)}
						aria-describedby="login-recordar-ayuda"
						className="absolute left-0 top-2 size-4 accent-remata-orange"
					/>
					<label htmlFor="login-recordar" className="block cursor-pointer py-1.5 text-xs font-semibold text-remata-ink">
						Recordar este equipo por 30 días
					</label>
					<p id="login-recordar-ayuda" className="text-xs text-remata-stone">
						Seguí usando tu contraseña sin repetir el código SMS en este navegador. Solo en equipos personales.
					</p>
				</div>
				<div className="relative pl-7">
					<input
						id="login-mantener"
						name="mantener"
						type="checkbox"
						value="on"
						defaultChecked={mantener}
						onChange={(event) => setMantener(event.currentTarget.checked)}
						aria-describedby="login-mantener-ayuda"
						className="absolute left-0 top-2 size-4 accent-remata-orange"
					/>
					<label htmlFor="login-mantener" className="block cursor-pointer py-1.5 text-xs font-semibold text-remata-ink">
						Mantener sesión iniciada
					</label>
					<p id="login-mantener-ayuda" className="text-xs text-remata-stone">
						Dejá tu sesión abierta después de cerrar el navegador. Solo en equipos personales.
					</p>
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
				{isPending ? "Ingresando..." : "Ingresar"}
			</button>
		</form>
	);
}
