"use client";

import Link from "next/link";
import type { Route } from "next";
import { useActionState, useCallback, useRef, useState } from "react";
import { crearTienda } from "@/lib/tienda/crear-tienda";
import { initialCrearTiendaActionState } from "@/lib/tienda/crear-tienda-state";
import { checkStoreSlugAvailability } from "@/lib/auth/actions/check-store-slug";
import { normalizeStoreSlug } from "@/lib/validations/auth/profile";
import type { StoreSlugAvailabilityState } from "@/lib/types/auth";

type CrearTiendaFormProps = {
	/** Where "Ahora no" goes (already validated by the page). */
	salirHref: string;
};

export function CrearTiendaForm({ salirHref }: CrearTiendaFormProps) {
	const [state, formAction, isPending] = useActionState(crearTienda, initialCrearTiendaActionState);
	// The server's slug error belongs to the submitted value: hide it once the
	// user edits the slug (only results newer than the last edit are shown).
	const [estadoAlEditar, setEstadoAlEditar] = useState(state);
	const [slugValue, setSlugValue] = useState("");
	const [slugCheck, setSlugCheck] = useState<StoreSlugAvailabilityState>({
		status: "idle",
		message: null,
		normalizedSlug: "",
	});
	const debounceRef = useRef<ReturnType<typeof setTimeout>>(null);

	const checkSlug = useCallback(async (raw: string) => {
		const normalized = normalizeStoreSlug(raw);

		if (normalized.length < 3) {
			setSlugCheck({ status: "idle", message: null, normalizedSlug: normalized });
			return;
		}

		setSlugCheck({ status: "checking", message: "Verificando...", normalizedSlug: normalized });
		let result: StoreSlugAvailabilityState;
		try {
			result = await checkStoreSlugAvailability({ slug: normalized });
		} catch (error) {
			// The server re-checks on submit, so a failed live check must not block it.
			console.error("[crear-tienda] slug availability check failed", error);
			result = { status: "idle", message: null, normalizedSlug: normalized };
		}
		// Ignore answers for a value the user already changed.
		setSlugCheck((actual) => (actual.normalizedSlug === normalized ? result : actual));
	}, []);

	const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const value = e.target.value;
		setSlugValue(value);
		setEstadoAlEditar(state);

		if (debounceRef.current) clearTimeout(debounceRef.current);
		debounceRef.current = setTimeout(() => checkSlug(value), 400);
	};

	const slugErrors = state !== estadoAlEditar ? state.fieldErrors.slug : undefined;
	const slugBloqueado = slugCheck.status === "taken" || slugCheck.status === "checking";

	return (
		<form action={formAction} className="flex flex-col gap-5">
			<div>
				<label htmlFor="slug" className="text-xs font-bold text-remata-ink">
					Nombre corto de tu tienda
				</label>
				<p className="mt-0.5 text-[10px] text-remata-stone">
					remata.bo/tiendas/
					<span className="font-semibold text-remata-orange">
						{normalizeStoreSlug(slugValue) || "tu-nombre-corto"}
					</span>
				</p>
				<div className="relative mt-2">
					<span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-remata-stone">@</span>
					<input
						id="slug"
						name="slug"
						type="text"
						value={slugValue}
						onChange={handleSlugChange}
						maxLength={24}
						autoComplete="off"
						required
						aria-invalid={!!(slugErrors || slugCheck.status === "taken" || slugCheck.status === "invalid")}
						className="field-shell pl-8"
					/>
				</div>
				{slugErrors ? (
					<p className="mt-1 text-xs text-red-600">{slugErrors[0]}</p>
				) : (
					slugCheck.message &&
					slugCheck.status !== "idle" && (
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
					)
				)}
			</div>

			{state.status === "error" && state.message && <div className="feedback-error">{state.message}</div>}

			<div className="flex flex-wrap items-center gap-3">
				<button
					type="submit"
					disabled={isPending || slugBloqueado}
					className="button-primary px-6 text-xs disabled:opacity-60"
				>
					{isPending ? "Creando..." : "Crear mi tienda"}
				</button>
				<Link
					href={salirHref as Route}
					className="text-xs font-semibold text-remata-stone hover:text-remata-ink"
				>
					Ahora no
				</Link>
			</div>
		</form>
	);
}
