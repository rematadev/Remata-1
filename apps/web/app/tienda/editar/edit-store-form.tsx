"use client";

import {
	useActionState,
	useEffect,
	useRef,
	useState,
	useCallback,
} from "react";
import { updateStore } from "@/lib/auth/actions/update-store";
import { initialUpdateStoreActionState } from "@/lib/auth/actions/update-store-state";
import { checkStoreSlugAvailability } from "@/lib/auth/actions/check-store-slug";
import { normalizeStoreSlug } from "@/lib/validations/auth/profile";
import type { StoreSlugAvailabilityState } from "@/lib/types/auth";

type EditStoreFormProps = {
	currentSlug: string;
	currentName: string;
};

export function EditStoreForm({
	currentSlug,
	currentName,
}: EditStoreFormProps) {
	const [state, formAction, isPending] = useActionState(
		updateStore,
		initialUpdateStoreActionState,
	);

	const [slugValue, setSlugValue] = useState(currentSlug);
	const [slugCheck, setSlugCheck] = useState<StoreSlugAvailabilityState>({
		status: "idle",
		message: null,
		normalizedSlug: currentSlug,
	});

	const debounceRef = useRef<ReturnType<typeof setTimeout>>(null);
	const nameRef = useRef<HTMLInputElement>(null);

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

			const result = await checkStoreSlugAvailability({ slug: normalized });
			setSlugCheck(result);
		},
		[currentSlug],
	);

	const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const value = e.target.value;
		setSlugValue(value);

		if (debounceRef.current) clearTimeout(debounceRef.current);
		debounceRef.current = setTimeout(() => checkSlug(value), 400);
	};

	// Focus name on mount
	useEffect(() => {
		nameRef.current?.focus();
	}, []);

	const slugErrors = state?.fieldErrors?.slug;
	const nameErrors = state?.fieldErrors?.fullName;

	const slugStatusIcon = {
		idle: null,
		checking: <span className="text-remata-stone">...</span>,
		available: <span className="text-emerald-600">✓</span>,
		taken: <span className="text-red-600">✗</span>,
		invalid: <span className="text-red-600">!</span>,
		error: <span className="text-amber-600">⚠</span>,
	}[slugCheck.status];

	return (
		<form action={formAction} className="flex flex-col gap-5">
			{/* Nombre del vendedor */}
			<div>
				<label htmlFor="fullName" className="text-xs font-bold text-remata-ink">
					Nombre del vendedor
				</label>
				<p className="mt-0.5 text-[10px] text-remata-stone">
					Se muestra en tu tienda y en las subastas.
				</p>
				<input
					ref={nameRef}
					id="fullName"
					name="fullName"
					type="text"
					defaultValue={currentName}
					maxLength={80}
					aria-invalid={!!nameErrors}
					className="field-shell mt-2"
				/>
				{nameErrors && (
					<p className="mt-1 text-xs text-red-600">{nameErrors[0]}</p>
				)}
			</div>

			{/* Slug de la tienda */}
			<div>
				<label htmlFor="slug" className="text-xs font-bold text-remata-ink">
					URL de tu tienda
				</label>
				<p className="mt-0.5 text-[10px] text-remata-stone">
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
					<p className="mt-1 text-xs text-red-600">{slugErrors[0]}</p>
				)}
				{!slugErrors && slugCheck.message && slugCheck.status !== "idle" && (
					<p
						className={`mt-1 text-xs ${
							slugCheck.status === "available"
								? "text-emerald-600"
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
					className="button-primary px-6 text-xs disabled:opacity-60"
				>
					{isPending ? "Guardando..." : "Guardar cambios"}
				</button>
			</div>
		</form>
	);
}
