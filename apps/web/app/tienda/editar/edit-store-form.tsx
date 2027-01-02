"use client";

import Link from "next/link";
import { useActionState, useRef, useState, useCallback } from "react";
import { updateStore } from "@/lib/auth/actions/update-store";
import { initialUpdateStoreActionState } from "@/lib/auth/actions/update-store-state";
import { checkStoreSlugAvailability } from "@/lib/auth/actions/check-store-slug";
import { normalizeStoreSlug } from "@/lib/validations/auth/profile";
import type { StoreSlugAvailabilityState } from "@/lib/types/auth";

type EditStoreFormProps = {
	currentSlug: string;
	/** Remata la ocultó: cambiar la dirección es pedir que la revisen. */
	oculta?: boolean;
};

export function EditStoreForm({ currentSlug, oculta }: EditStoreFormProps) {
	const [state, formAction, isPending] = useActionState(
		updateStore,
		initialUpdateStoreActionState,
	);

	// Hide the server's slug error once the user edits the slug again.
	const [estadoAlEditar, setEstadoAlEditar] = useState(state);
	const [slugValue, setSlugValue] = useState(currentSlug);
	const [slugCheck, setSlugCheck] = useState<StoreSlugAvailabilityState>({
		status: "idle",
		message: null,
		normalizedSlug: currentSlug,
	});

	const debounceRef = useRef<ReturnType<typeof setTimeout>>(null);

	// Debounced slug availability check
	const checkSlug = useCallback(
		async (raw: string) => {
			const normalized = normalizeStoreSlug(raw);

			if (normalized.length < 3) {
				setSlugCheck({
					status: "idle",
					message: null,
					normalizedSlug: normalized,
				});
				return;
			}

			// Si es el mismo slug actual, no verificar
			if (normalized === currentSlug) {
				setSlugCheck({
					status: "available",
					message: "Tu slug actual.",
					normalizedSlug: normalized,
				});
				return;
			}

			setSlugCheck({
				status: "checking",
				message: "Verificando...",
				normalizedSlug: normalized,
			});

			let result: StoreSlugAvailabilityState;
			try {
				result = await checkStoreSlugAvailability({ slug: normalized });
			} catch (error) {
				// The server re-checks on save, so a failed live check must not block it.
				console.error("[editar-tienda] slug availability check failed", error);
				result = { status: "idle", message: null, normalizedSlug: normalized };
			}
			// Ignore answers for a value the user already changed.
			setSlugCheck((actual) => (actual.normalizedSlug === normalized ? result : actual));
		},
		[currentSlug],
	);

	const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const value = e.target.value;
		setSlugValue(value);
		setEstadoAlEditar(state);
		// Track the value being checked right away so a late answer for the
		// previous value is ignored.
		setSlugCheck((actual) => ({ ...actual, normalizedSlug: normalizeStoreSlug(value) }));

		if (debounceRef.current) clearTimeout(debounceRef.current);
		debounceRef.current = setTimeout(() => checkSlug(value), 400);
	};

	const slugErrors = state !== estadoAlEditar ? state?.fieldErrors?.slug : undefined;

	const slugStatusIcon = {
		idle: null,
		checking: <span className="text-remata-stone">...</span>,
		available: <span className="text-emerald-700">✓</span>,
		taken: <span className="text-red-600">✗</span>,
		invalid: <span className="text-red-600">!</span>,
		error: <span className="text-remata-red-live">⚠</span>,
	}[slugCheck.status];

	return (
		<form action={formAction} className="flex flex-col gap-5">
			{/* Nombre: datos personales, se editan en /perfil */}
			<p className="text-sm text-remata-stone">
				Tu nombre, apellido y datos de contacto se editan en{" "}
				<Link href="/perfil" className="font-semibold text-remata-orange hover:underline">
					Mi perfil
				</Link>
				.
			</p>

			{/* Slug de la tienda */}
			<div>
				<label htmlFor="slug" className="text-sm font-bold text-remata-ink">
					{oculta ? "Nueva dirección de tu tienda" : "URL de tu tienda"}
				</label>
				<p className="mt-0.5 text-sm text-remata-stone">
					remata.bo/tiendas/
					<span className="font-semibold text-remata-orange">
						{normalizeStoreSlug(slugValue) || "tu-tienda"}
					</span>
				</p>
				<div className="relative mt-2">
					<span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-remata-stone">
						@
					</span>
					<input
						id="slug"
						name="slug"
						type="text"
						value={slugValue}
						onChange={handleSlugChange}
						maxLength={24}
						aria-invalid={
							!!(
								slugErrors ||
								slugCheck.status === "taken" ||
								slugCheck.status === "invalid"
							)
						}
						className="field-shell pl-8"
					/>
					{slugStatusIcon && (
						<span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm">
							{slugStatusIcon}
						</span>
					)}
				</div>
				{slugErrors && (
					<p className="mt-1 text-sm text-red-600">{slugErrors[0]}</p>
				)}
				{!slugErrors && slugCheck.message && slugCheck.status !== "idle" && (
					<p
						className={`mt-1 text-sm ${
							slugCheck.status === "available"
								? "text-emerald-700"
								: slugCheck.status === "taken" || slugCheck.status === "invalid"
									? "text-red-600"
									: "text-remata-stone"
						}`}
					>
						{slugCheck.message}
					</p>
				)}
			</div>

			{/* Feedback global */}
			{state?.status === "error" && state.message && (
				<div className="feedback-error">{state.message}</div>
			)}
			{state?.status === "success" && state.message && (
				<div className="feedback-success">{state.message}</div>
			)}

			{/* Botones */}
			<div className="flex gap-2">
				<button
					type="submit"
					disabled={
						isPending ||
						slugCheck.status === "taken" ||
						slugCheck.status === "checking"
					}
					className="button-primary px-6 text-sm disabled:opacity-60"
				>
					{isPending ? "Guardando..." : oculta ? "Guardar la dirección" : "Guardar cambios"}
				</button>
			</div>
		</form>
	);
}
