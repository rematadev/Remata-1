import { expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => {
	const cliente = {
		auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
		schema: () => cliente,
		rpc,
	};
	return { createServerSupabaseClient: async () => cliente };
});

import { checkStoreSlugAvailability } from "./check-store-slug";

it.each([
	[{ data: true, error: null }, "available"],
	[{ data: false, error: null }, "taken"],
	[{ data: null, error: { message: "x" } }, "error"],
])("usa tienda_disponible: %o → %s", async (respuesta, estado) => {
	rpc.mockResolvedValueOnce(respuesta);
	expect((await checkStoreSlugAvailability({ slug: "mi-tienda" })).status).toBe(estado);
	expect(rpc).toHaveBeenLastCalledWith("tienda_disponible", { p_slug: "mi-tienda" });
});
