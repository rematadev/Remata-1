import { afterEach, describe, expect, it, vi } from "vitest";

const { createServerMock, revalidatePathMock, redirectMock } = vi.hoisted(() => ({
	createServerMock: vi.fn(),
	revalidatePathMock: vi.fn(),
	redirectMock: vi.fn((destino: string) => {
		throw new Error(`NEXT_REDIRECT ${destino}`);
	}),
}));

vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: createServerMock }));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));

import { crearTienda } from "./crear-tienda";
import { initialCrearTiendaActionState } from "./crear-tienda-state";

type ErrorDb = { code?: string; message: string } | null;

type Opciones = {
	usuario?: { id: string } | null;
	tiendaConSlug?: { usuario_id: string } | null;
	errorInsert?: ErrorDb;
	productosVinculados?: { id: string }[];
	errorProductos?: ErrorDb;
};

function preparar(opciones: Opciones = {}) {
	const usuario = opciones.usuario === undefined ? { id: "user-1" } : opciones.usuario;
	const llamadas: unknown[][] = [];
	const cliente = {
		auth: {
			getUser: () => Promise.resolve({ data: { user: usuario }, error: null }),
		},
		schema: () => cliente,
		from: (tabla: string) => ({
			select: () => ({
				eq: (columna: string, valor: string) => ({
					maybeSingle: () => {
						llamadas.push(["select", tabla, columna, valor]);
						return Promise.resolve({ data: opciones.tiendaConSlug ?? null, error: null });
					},
				}),
			}),
			insert: (fila: unknown) => {
				llamadas.push(["insert", tabla, fila]);
				return {
					select: () => ({
						single: () =>
							Promise.resolve(
								opciones.errorInsert
									? { data: null, error: opciones.errorInsert }
									: { data: { id: "tienda-nueva" }, error: null },
							),
					}),
				};
			},
			update: (valores: unknown) => ({
				eq: (columna: string, valor: string) => ({
					is: (columnaNula: string, nulo: null) => ({
						select: () => {
							llamadas.push(["update", tabla, valores, columna, valor, columnaNula, nulo]);
							return Promise.resolve(
								opciones.errorProductos
									? { data: null, error: opciones.errorProductos }
									: { data: opciones.productosVinculados ?? [], error: null },
							);
						},
					}),
				}),
			}),
		}),
	};
	createServerMock.mockResolvedValue(cliente);
	return llamadas;
}

function formulario(slug: string): FormData {
	const datos = new FormData();
	datos.set("slug", slug);
	return datos;
}

afterEach(() => {
	createServerMock.mockReset();
	revalidatePathMock.mockReset();
	redirectMock.mockClear();
	vi.restoreAllMocks();
});

describe("crearTienda", () => {
	it("requires a session and writes nothing without one", async () => {
		const llamadas = preparar({ usuario: null });

		const estado = await crearTienda(initialCrearTiendaActionState, formulario("mi-tienda"));

		expect(estado).toEqual({
			status: "error",
			message: "Tu sesión expiró. Volvé a ingresar.",
			fieldErrors: {},
		});
		expect(llamadas).toEqual([]);
		expect(revalidatePathMock).not.toHaveBeenCalled();
	});

	it("rejects an invalid name with the schema message and writes nothing", async () => {
		const llamadas = preparar();

		const estado = await crearTienda(initialCrearTiendaActionState, formulario("ab"));

		expect(estado).toEqual({
			status: "error",
			message: "Revisá el nombre de tu tienda.",
			fieldErrors: { slug: ["Tu tienda necesita al menos 3 caracteres."] },
		});
		expect(llamadas).toEqual([]);
	});

	it("rejects a name already used by another store without inserting", async () => {
		const llamadas = preparar({ tiendaConSlug: { usuario_id: "otra" } });

		const estado = await crearTienda(initialCrearTiendaActionState, formulario("mi-tienda"));

		expect(estado).toEqual({
			status: "error",
			message: null,
			fieldErrors: { slug: ["Ese nombre de tienda ya está en uso."] },
		});
		expect(llamadas).toEqual([["select", "tiendas", "slug", "mi-tienda"]]);
		expect(revalidatePathMock).not.toHaveBeenCalled();
	});

	it("maps a slug unique violation on insert (race) to the taken message", async () => {
		preparar({
			errorInsert: {
				code: "23505",
				message: 'duplicate key value violates unique constraint "tiendas_slug_key"',
			},
		});

		const estado = await crearTienda(initialCrearTiendaActionState, formulario("mi-tienda"));

		expect(estado).toEqual({
			status: "error",
			message: null,
			fieldErrors: { slug: ["Ese nombre de tienda ya está en uso."] },
		});
		expect(revalidatePathMock).not.toHaveBeenCalled();
	});

	it("sends a user who already has a store to the edit view", async () => {
		const llamadas = preparar({
			errorInsert: {
				code: "23505",
				message: 'duplicate key value violates unique constraint "tiendas_usuario_id_key"',
			},
		});

		await expect(
			crearTienda(initialCrearTiendaActionState, formulario("mi-tienda")),
		).rejects.toThrow("NEXT_REDIRECT");
		expect(redirectMock.mock.calls).toEqual([["/tienda/editar"]]);
		expect(llamadas.some((llamada) => llamada[0] === "update")).toBe(false);
	});

	it("sends a user whose own store already has that name to the edit view without inserting", async () => {
		const llamadas = preparar({ tiendaConSlug: { usuario_id: "user-1" } });

		await expect(
			crearTienda(initialCrearTiendaActionState, formulario("mi-tienda")),
		).rejects.toThrow("NEXT_REDIRECT");
		expect(redirectMock.mock.calls).toEqual([["/tienda/editar"]]);
		expect(llamadas).toEqual([["select", "tiendas", "slug", "mi-tienda"]]);
	});

	it("returns a generic error when the insert fails for another reason", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		preparar({ errorInsert: { code: "42501", message: "permission denied" } });

		const estado = await crearTienda(initialCrearTiendaActionState, formulario("mi-tienda"));

		expect(estado).toEqual({
			status: "error",
			message: "No pudimos crear tu tienda. Intentá de nuevo.",
			fieldErrors: {},
		});
		expect(redirectMock).not.toHaveBeenCalled();
	});

	it("creates the store for the signed-in user and goes to the edit view", async () => {
		const llamadas = preparar();

		await expect(
			crearTienda(initialCrearTiendaActionState, formulario(" Mi Tienda ")),
		).rejects.toThrow("NEXT_REDIRECT");

		expect(redirectMock.mock.calls).toEqual([["/tienda/editar?creada=1"]]);
		expect(llamadas).toEqual([
			["select", "tiendas", "slug", "mi-tienda"],
			["insert", "tiendas", { usuario_id: "user-1", slug: "mi-tienda" }],
			["update", "productos", { tienda_id: "tienda-nueva" }, "vendedor_id", "user-1", "tienda_id", null],
		]);
		expect(revalidatePathMock.mock.calls).toEqual([["/tienda/editar"], ["/perfil"], ["/vender"]]);
	});

	it("tells the user when existing auctions were attached to the new store", async () => {
		preparar({ productosVinculados: [{ id: "prod-1" }, { id: "prod-2" }] });

		await expect(
			crearTienda(initialCrearTiendaActionState, formulario("mi-tienda")),
		).rejects.toThrow("NEXT_REDIRECT");
		expect(redirectMock.mock.calls).toEqual([["/tienda/editar?creada=1&vinculadas=1"]]);
	});

	it("still creates the store when attaching products fails", async () => {
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
		preparar({ errorProductos: { message: "boom" } });

		await expect(
			crearTienda(initialCrearTiendaActionState, formulario("mi-tienda")),
		).rejects.toThrow("NEXT_REDIRECT");
		expect(redirectMock.mock.calls).toEqual([["/tienda/editar?creada=1"]]);
		expect(consola).toHaveBeenCalled();
	});
});
