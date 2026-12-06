"use client";

import {
	useActionState,
	useEffect,
	useRef,
	useState,
	useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { AtSign, Store, User } from "lucide-react";
import { completeProfile } from "@/lib/auth/actions/complete-profile";
import { initialCompleteProfileActionState } from "@/lib/auth/actions/complete-profile-state";
import { checkStoreSlugAvailability } from "@/lib/auth/actions/check-store-slug";
import { normalizeStoreSlug } from "@/lib/validations/auth/profile";
import type { StoreSlugAvailabilityState } from "@/lib/types/auth";
import type { Route } from "next";
import { NombreUsuarioField } from "@/app/auth/nombre-usuario-field";

type CompleteProfileFormProps = {
	phone: string;
	redirect?: string;
	/** Username from the signup metadata; persisted by the action. */
	nombreUsuarioRegistro?: string | null;
	nombreUsuarioDisponible?: boolean;
};

export function CompleteProfileForm({
	phone,
	redirect,
	nombreUsuarioRegistro = null,
	nombreUsuarioDisponible = true,
}: CompleteProfileFormProps) {
	const router = useRouter();
	const nameRef = useRef<HTMLInputElement>(null);

	const [state, formAction, isPending] = useActionState(
		completeProfile,
		initialCompleteProfileActionState,
	);

	const [isSeller, setIsSeller] = useState(false);
	const [slugInput, setSlugInput] = useState("");
	const [slugState, setSlugState] = useState<StoreSlugAvailabilityState>({
		status: "idle",
		message: null,
		normalizedSlug: "",
	});
	const [, startSlugTransition] = useTransition();

	// Auto-redirect on success
	useEffect(() => {
		if (state?.status === "success" && state.redirectTo) {
			router.push(state.redirectTo as Route);
		}
	}, [state?.status, state?.redirectTo, router]);

	// Focus on mount
	useEffect(() => {
		nameRef.current?.focus();
	}, []);

	// Debounced slug check
	useEffect(() => {
		if (!isSeller || slugInput.length < 3) {
			setSlugState({ status: "idle", message: null, normalizedSlug: "" });
			return;
		}

		const normalized = normalizeStoreSlug(slugInput);
		if (normalized.length < 3) return;

		const timeout = setTimeout(() => {
			setSlugState({
				status: "checking",
				message: "Verificando...",
				normalizedSlug: normalized,
			});

			startSlugTransition(async () => {
				const result = await checkStoreSlugAvailability({ slug: normalized });
				setSlugState(result);
			});
		}, 500);

		return () => clearTimeout(timeout);
	}, [slugInput, isSeller]);

	const nameErrors = state?.fieldErrors?.fullName;
	const slugErrors = state?.fieldErrors?.storeSlug;
	const nombreUsuarioErrors = state?.fieldErrors?.nombreUsuario;
	// Ask for another username only when the signup one was taken meanwhile.
	const pedirNombreUsuario =
		(!!nombreUsuarioRegistro && !nombreUsuarioDisponible) || !!nombreUsuarioErrors;

	return (
		<form action={formAction} className="flex flex-col gap-4">
			{/* Hidden fields */}
			<input type="hidden" name="phone" value={phone} />
			{redirect && <input type="hidden" name="redirect" value={redirect} />}

			{/* Usuario elegido al registrarse */}
			{pedirNombreUsuario ? (
				<div>
					<p className="mb-2 text-xs text-remata-stone">
						{nombreUsuarioRegistro && !nombreUsuarioDisponible
							? `El usuario @${nombreUsuarioRegistro} se ocupó mientras verificabas tu celular. Elegí otro.`
							: "Elegí tu nombre de usuario."}
					</p>
					<NombreUsuarioField
						serverErrors={nombreUsuarioErrors}
						icon={<AtSign size={18} />}
					/>
				</div>
			) : (
				nombreUsuarioRegistro && (
					<p className="rounded-xl bg-remata-sand/30 px-3 py-2 text-xs text-remata-stone">
						Tu usuario:{" "}
						<span className="font-semibold text-remata-ink">@{nombreUsuarioRegistro}</span>
					</p>
				)
			)}

			{/* Nombre completo */}
			<div>
				<label
					htmlFor="profile-name"
					className="mb-1.5 block text-xs font-semibold text-remata-ink"
				>
					Nombre completo
				</label>
				<div className="relative">
					<User
						className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
						size={18}
					/>
					<input
						ref={nameRef}
						id="profile-name"
						name="fullName"
						type="text"
						autoComplete="name"
						placeholder="Juan Pérez"
						aria-invalid={!!nameErrors}
						aria-describedby={nameErrors ? "name-error" : undefined}
						className="field-shell pl-10"
					/>
				</div>
				{nameErrors && (
					<p id="name-error" className="mt-1.5 text-xs text-red-600">
						{nameErrors[0]}
					</p>
				)}
			</div>

			{/* Toggle vendedor */}
			<div className="flex items-center gap-3 rounded-xl border border-black/[0.06] bg-remata-sand/30 p-3">
				<button
					type="button"
					role="switch"
					aria-checked={isSeller}
					onClick={() => setIsSeller(!isSeller)}
					className={`
            relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200
            ${isSeller ? "bg-remata-orange" : "bg-remata-stone/20"}
          `}
				>
					<span
						className={`
              absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200
              ${isSeller ? "translate-x-5" : "translate-x-0"}
            `}
					/>
				</button>
				<input type="hidden" name="isSeller" value={isSeller ? "on" : ""} />
				<div>
					<p className="text-sm font-semibold text-remata-ink">Quiero vender</p>
					<p className="text-[11px] text-remata-stone">
						Creá tu tienda y publicá productos
					</p>
				</div>
			</div>

			{/* Slug de tienda (solo si es vendedor) */}
			{isSeller && (
				<div>
					<label
						htmlFor="profile-slug"
						className="mb-1.5 block text-xs font-semibold text-remata-ink"
					>
						Nombre de tu tienda
					</label>
					<div className="relative">
						<Store
							className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/40"
							size={18}
						/>
						<input
							id="profile-slug"
							name="storeSlug"
							type="text"
							autoComplete="off"
							placeholder="mi-tienda"
							maxLength={24}
							value={slugInput}
							onChange={(e) => setSlugInput(e.target.value)}
							aria-invalid={!!slugErrors || slugState.status === "taken"}
							aria-describedby="slug-feedback"
							className="field-shell pl-10"
						/>
					</div>

					{/* Feedback de disponibilidad */}
					<div id="slug-feedback" className="mt-1.5">
						{slugState.status === "checking" && (
							<p className="text-xs text-remata-stone">
								Verificando disponibilidad...
							</p>
						)}
						{slugState.status === "available" && (
							<p className="text-xs text-emerald-600">
								✓ remata.bo/@{slugState.normalizedSlug} — disponible
							</p>
						)}
						{slugState.status === "taken" && (
							<p className="text-xs text-red-600">{slugState.message}</p>
						)}
						{slugState.status === "invalid" && (
							<p className="text-xs text-red-600">{slugState.message}</p>
						)}
						{slugErrors && slugState.status === "idle" && (
							<p className="text-xs text-red-600">{slugErrors[0]}</p>
						)}
					</div>
				</div>
			)}

			{/* Feedback general */}
			{state?.status === "error" &&
				!nameErrors &&
				!slugErrors &&
				!nombreUsuarioErrors &&
				state.message && <div className="feedback-error">{state.message}</div>}

			{state?.status === "success" && state.message && (
				<div className="feedback-success">{state.message}</div>
			)}

			{/* Submit */}
			<button
				type="submit"
				disabled={isPending}
				className="button-primary mt-1 w-full disabled:opacity-60"
			>
				{isPending
					? "Creando tu cuenta..."
					: isSeller
						? "Crear cuenta de vendedor"
						: "Crear mi cuenta"}
			</button>
		</form>
	);
}
