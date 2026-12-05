import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { completeProfile } from "./complete-profile";

type Respuesta = { data: unknown; error: null };

// supabase-js implements rpc as a class method that reads this.rest.
class ClienteFalso {
	llamadasRpc: unknown[][] = [];
	auth = {
		getUser: () =>
			Promise.resolve({
				data: { user: { id: "carla-1", phone: "59171111111" } },
				error: null,
			}),
	};
	rest = {
		rpc: (...args: unknown[]): Promise<Respuesta> => {
			this.llamadasRpc.push(args);
			return Promise.resolve({ data: [], error: null });
		},
	};
	rpc(fn: string, args: object) {
		return this.rest.rpc(fn, args);
	}
	schema() {
		return {
			from: () => ({
				select: () => ({
					eq: () => ({
						maybeSingle: (): Promise<Respuesta> =>
							Promise.resolve({ data: null, error: null }),
					}),
				}),
			}),
		};
	}
}

function formularioVendedor(): FormData {
	const datos = new FormData();
	datos.set("fullName", "Carla Vendedora");
	datos.set("phone", "59171111111");
	datos.set("isSeller", "on");
	datos.set("storeSlug", "carla-tienda");
	return datos;
}

const estadoInicial = {
	status: "idle",
	message: null,
	fieldErrors: {},
	redirectTo: null,
} as const;

afterEach(() => {
	createClientMock.mockReset();
});

describe("completeProfile (seller)", () => {
	it("calls complete_vendedor_onboarding keeping the client's this and succeeds", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioVendedor());

		expect(cliente.llamadasRpc).toEqual([
			[
				"complete_vendedor_onboarding",
				{
					p_nombre_completo: "Carla Vendedora",
					p_telefono: "71111111",
					p_store_slug: "carla-tienda",
				},
			],
		]);
		expect(estado.status).toBe("success");
		expect(estado.message).toBe(
			"Tu perfil vendedor y tu tienda quedaron listos en una sola operación.",
		);
	});
});
