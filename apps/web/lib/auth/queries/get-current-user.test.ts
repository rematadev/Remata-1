import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { getCurrentUser } from "./get-current-user";

type Fila = Record<string, unknown>;

function clienteFalso(usuario: Fila, tienda: Fila | null, errorTienda: { message: string } | null = null) {
	const tablasConsultadas: string[] = [];
	const cliente = {
		auth: {
			getUser: () =>
				Promise.resolve({ data: { user: { id: "user-1", phone: "59171234567" } }, error: null }),
		},
		schema: () => ({
			from: (tabla: string) => {
				tablasConsultadas.push(tabla);
				return {
					select: () => ({
						eq: () => ({
							maybeSingle: () =>
								Promise.resolve(
									tabla === "tiendas"
										? { data: errorTienda ? null : tienda, error: errorTienda }
										: { data: usuario, error: null },
								),
						}),
					}),
				};
			},
		}),
	};
	return { cliente, tablasConsultadas };
}

const USUARIO: Fila = {
	id: "user-1",
	telefono: "71234567",
	nombre_completo: "Diego Suárez",
	es_vendedor: false,
	nombre: "Diego",
	apellido: "Suárez",
	email: "diego@example.com",
	ciudad: null,
	zona: null,
	mostrar_telefono: false,
	foto_perfil: "a.jpg",
};

afterEach(() => {
	createClientMock.mockReset();
	vi.restoreAllMocks();
});

describe("getCurrentUser", () => {
	it("returns the store slug of a user with a store even when es_vendedor is false", async () => {
		const { cliente, tablasConsultadas } = clienteFalso(USUARIO, { slug: "diego-shop" });
		createClientMock.mockResolvedValue(cliente);

		const resultado = await getCurrentUser();

		expect(tablasConsultadas).toEqual(["usuarios", "tiendas"]);
		expect(resultado.status).toBe("authenticated");
		expect(resultado.user?.profile).toEqual({
			id: "user-1",
			phone: "71234567",
			fullName: "Diego Suárez",
			nombre: "Diego",
			apellido: "Suárez",
			email: "diego@example.com",
			ciudad: null,
			zona: null,
			mostrarTelefono: false,
			fotoPerfil: "a.jpg",
			storeSlug: "diego-shop",
		});
	});

	it("leaves storeSlug null for a user without a store", async () => {
		const { cliente } = clienteFalso({ ...USUARIO, es_vendedor: true }, null);
		createClientMock.mockResolvedValue(cliente);

		const resultado = await getCurrentUser();

		expect(resultado.user?.profile?.storeSlug).toBeNull();
		expect(resultado.user?.profile).not.toHaveProperty("isSeller");
	});

	it("keeps the session when the store lookup fails, with storeSlug null and a logged error", async () => {
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { cliente } = clienteFalso(USUARIO, { slug: "diego-shop" }, { message: "boom" });
		createClientMock.mockResolvedValue(cliente);

		const resultado = await getCurrentUser();

		expect(resultado.status).toBe("authenticated");
		expect(resultado.message).toBeNull();
		expect(resultado.user?.id).toBe("user-1");
		expect(resultado.user?.profile?.fullName).toBe("Diego Suárez");
		expect(resultado.user?.profile?.storeSlug).toBeNull();
		expect(consola).toHaveBeenCalledTimes(1);
	});
});
