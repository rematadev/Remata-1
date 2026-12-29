"use client";

import { useActionState } from "react";
import { recuperarProducto } from "@/lib/publicar/recuperar";

export function RecuperarBoton({ productoId, titulo }: { productoId: string; titulo: string }) {
	const [error, recuperar, pendiente] = useActionState(async () => {
		try {
			return (await recuperarProducto(productoId)).error;
		} catch {
			return "No pudimos recuperar el producto. Revisá tu conexión e intentá de nuevo.";
		}
	}, null);

	return (
		<form action={recuperar} className="flex flex-col items-end gap-1">
			<button
				type="submit"
				disabled={pendiente}
				aria-label={`Recuperar ${titulo}`}
				className="button-secondary px-4 text-sm disabled:opacity-60"
			>
				{pendiente ? "Recuperando…" : "Recuperar"}
			</button>
			{error && (
				<p role="alert" className="text-xs font-semibold text-red-700">
					{error}
				</p>
			)}
		</form>
	);
}
