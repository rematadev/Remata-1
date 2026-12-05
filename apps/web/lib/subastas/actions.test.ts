import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { pujarEnSubasta } from "./actions";

type RespuestaRpc = { data: Record<string, unknown>; error: null };

// supabase-js implements rpc as a class method that reads this.rest.
class ClienteFalso {
	llamadas: unknown[][] = [];
	auth = {
		getUser: () =>
			Promise.resolve({ data: { user: { id: "comprador-1" } }, error: null }),
	};
	rest = {
		rpc: (...args: unknown[]): Promise<RespuestaRpc> => {
			this.llamadas.push(args);
			return Promise.resolve({
				data: { ok: true, puja_id: "p-1", precio_actual: 150 },
				error: null,
			});
		},
	};
	rpc(fn: string, args: object) {
		return this.rest.rpc(fn, args);
	}
}

function formulario(subastaId: string, monto: string): FormData {
	const datos = new FormData();
	datos.set("subastaId", subastaId);
	datos.set("monto", monto);
	return datos;
}

const estadoInicial = { status: "idle", message: null, result: null } as const;

afterEach(() => {
	createClientMock.mockReset();
});

describe("pujarEnSubasta", () => {
	it("calls procesar_puja keeping the client's this and returns success", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

		const estado = await pujarEnSubasta(estadoInicial, formulario("sub-1", "150"));

		expect(cliente.llamadas).toEqual([
			[
				"procesar_puja",
				{ p_subasta_id: "sub-1", p_comprador_id: "comprador-1", p_monto: 150 },
			],
		]);
		expect(estado.status).toBe("success");
		expect(estado.message).toBe("¡Puja de Bs 150 registrada!");
	});

	it("returns the RPC business error unchanged", async () => {
		const cliente = new ClienteFalso();
		cliente.rest.rpc = () =>
			Promise.resolve({
				data: { ok: false, error: "No podés pujar en tu propia subasta." },
				error: null,
			});
		createClientMock.mockResolvedValue(cliente);

		const estado = await pujarEnSubasta(estadoInicial, formulario("sub-1", "150"));

		expect(estado.status).toBe("error");
		expect(estado.message).toBe("No podés pujar en tu propia subasta.");
	});
});
