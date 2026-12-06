import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { checkNombreUsuarioDisponible } from "./check-nombre-usuario";

function cliente(respuesta: { data: boolean | null; error: { message: string } | null }) {
	const llamadas: unknown[][] = [];
	return {
		llamadas,
		rpc(fn: string, args: object) {
			llamadas.push([fn, args]);
			return Promise.resolve(respuesta);
		},
	};
}

afterEach(() => {
	createClientMock.mockReset();
});

describe("checkNombreUsuarioDisponible", () => {
	it("reports an invalid format without querying", async () => {
		const falso = cliente({ data: true, error: null });
		createClientMock.mockResolvedValue(falso);

		expect(await checkNombreUsuarioDisponible({ nombreUsuario: "a b" })).toEqual({
			status: "invalid",
			message:
				"El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.",
			nombreUsuario: "",
		});
		expect(falso.llamadas).toEqual([]);
	});

	it("checks the normalized username and reports it available", async () => {
		const falso = cliente({ data: true, error: null });
		createClientMock.mockResolvedValue(falso);

		expect(await checkNombreUsuarioDisponible({ nombreUsuario: " Diego_SCZ " })).toEqual({
			status: "available",
			message: "Disponible.",
			nombreUsuario: "diego_scz",
		});
		expect(falso.llamadas).toEqual([
			["nombre_usuario_disponible", { p_nombre_usuario: "diego_scz" }],
		]);
	});

	it("reports a taken username", async () => {
		createClientMock.mockResolvedValue(cliente({ data: false, error: null }));

		expect(await checkNombreUsuarioDisponible({ nombreUsuario: "diego_scz" })).toEqual({
			status: "taken",
			message: "Ese usuario ya está en uso.",
			nombreUsuario: "diego_scz",
		});
	});
});
