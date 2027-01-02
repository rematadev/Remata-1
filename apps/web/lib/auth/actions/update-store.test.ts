import { afterEach, describe, expect, it, vi } from "vitest";

const { createServerMock } = vi.hoisted(() => ({ createServerMock: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createServerMock,
}));

import { updateStore } from "./update-store";
import { initialUpdateStoreActionState } from "./update-store-state";

function preparar(tiendaExistente: { usuario_id: string; slug: string } | null = null) {
	const escrituras: unknown[] = [];
	const cliente = {
		auth: {
			getUser: () => Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
		},
		schema: () => cliente,
		rpc: () => Promise.resolve({ data: !tiendaExistente || tiendaExistente.usuario_id === "user-1", error: null }),
		from: (tabla: string) => ({
			update: (valores: unknown) => ({
				eq: (columna: string, valor: string) => {
					escrituras.push([tabla, valores, columna, valor]);
					return Promise.resolve({ error: null });
				},
			}),
		}),
	};
	createServerMock.mockResolvedValue(cliente);
	return escrituras;
}

function formulario(campos: Record<string, string>): FormData {
	const datos = new FormData();
	for (const [clave, valor] of Object.entries(campos)) {
		datos.set(clave, valor);
	}
	return datos;
}

afterEach(() => {
	createServerMock.mockReset();
});

describe("updateStore", () => {
	it("only updates the store slug, never the seller's name", async () => {
		const escrituras = preparar();

		const estado = await updateStore(
			initialUpdateStoreActionState,
			formulario({ slug: " Mi Tienda ", fullName: "Otro Nombre" }),
		);

		expect(escrituras).toEqual([["tiendas", { slug: "mi-tienda" }, "usuario_id", "user-1"]]);
		expect(estado).toEqual({ status: "success", message: "Tienda actualizada.", fieldErrors: {} });
	});

	it("does not require a name field", async () => {
		preparar();

		const estado = await updateStore(initialUpdateStoreActionState, formulario({ slug: "mi-tienda" }));

		expect(estado.status).toBe("success");
	});

	it("rejects a slug taken by another store without writing", async () => {
		const escrituras = preparar({ usuario_id: "otra", slug: "mi-tienda" });

		const estado = await updateStore(initialUpdateStoreActionState, formulario({ slug: "mi-tienda" }));

		expect(escrituras).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: null,
			fieldErrors: { slug: ["Ese nombre ya está ocupado por otra tienda."] },
		});
	});
});
