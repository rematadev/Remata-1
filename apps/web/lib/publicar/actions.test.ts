import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { publicarProducto } from "./actions";
import { initialPublicarActionState } from "./action-state";

type Respuesta = { data: unknown; error: { message: string } | null };

class ClienteFalso {
	inserts: { tabla: string; fila: Record<string, unknown> }[] = [];
	borrados: string[] = [];
	errorSubasta: { message: string } | null = null;
	errorTienda: { message: string } | null = null;

	constructor(private readonly tienda: { id: string } | null) {}

	auth = {
		getUser: () => Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
	};

	schema() {
		return {
			from: (tabla: string) => ({
				select: () => ({
					eq: () => ({
						maybeSingle: (): Promise<Respuesta> =>
							Promise.resolve(
								this.errorTienda
									? { data: null, error: this.errorTienda }
									: { data: this.tienda, error: null },
							),
					}),
				}),
				insert: (fila: Record<string, unknown>) => {
					this.inserts.push({ tabla, fila });
					return {
						select: () => ({
							single: (): Promise<Respuesta> => {
								if (tabla === "subastas" && this.errorSubasta) {
									return Promise.resolve({ data: null, error: this.errorSubasta });
								}
								return Promise.resolve({
									data: { id: tabla === "productos" ? "prod-1" : "sub-1" },
									error: null,
								});
							},
						}),
					};
				},
				delete: () => ({
					eq: (_col: string, id: string) => {
						this.borrados.push(`${tabla}:${id}`);
						return Promise.resolve({ data: null, error: null });
					},
				}),
			}),
		};
	}
}

function formulario(): FormData {
	const datos = new FormData();
	datos.set("titulo", "Bicicleta de montaña");
	datos.set("descripcion", "Rodado 29, poco uso, frenos recién cambiados.");
	datos.set("categoriaId", "deportes");
	datos.set("subcategoriaId", "deportes-bicicletas");
	datos.set("condicion", "buen_estado");
	datos.set("precioBase", "1000");
	datos.set("incrementoMinimo", "50");
	datos.set("duracion", "1d");
	return datos;
}

function productoInsertado(cliente: ClienteFalso) {
	return cliente.inserts.find((i) => i.tabla === "productos")?.fila;
}

afterEach(() => {
	createClientMock.mockReset();
});

describe("publicarProducto", () => {
	it("publishes without a store: the product goes in with tienda_id null", async () => {
		const cliente = new ClienteFalso(null);
		createClientMock.mockResolvedValue(cliente);

		const estado = await publicarProducto(initialPublicarActionState, formulario());

		expect(estado).toEqual({
			status: "success",
			message: "¡Tu subasta está en vivo!",
			fieldErrors: {},
			subastaId: "sub-1",
		});
		expect(productoInsertado(cliente)).toMatchObject({ tienda_id: null, vendedor_id: "user-1" });
		expect(cliente.inserts.map((i) => i.tabla)).toEqual(["productos", "subastas"]);
	});

	it("attaches the user's own store when there is one", async () => {
		const cliente = new ClienteFalso({ id: "tienda-1" });
		createClientMock.mockResolvedValue(cliente);

		const estado = await publicarProducto(initialPublicarActionState, formulario());

		expect(estado.status).toBe("success");
		expect(productoInsertado(cliente)).toMatchObject({ tienda_id: "tienda-1", vendedor_id: "user-1" });
	});

	it("does not insert anything when the store lookup fails", async () => {
		const cliente = new ClienteFalso({ id: "tienda-1" });
		cliente.errorTienda = { message: "boom" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await publicarProducto(initialPublicarActionState, formulario());

		expect(estado).toEqual({
			status: "error",
			message: "No pudimos crear el producto. Intentá de nuevo.",
			fieldErrors: {},
			subastaId: null,
		});
		expect(cliente.inserts).toEqual([]);
		expect(cliente.borrados).toEqual([]);
	});

	it("still removes the product when the auction cannot be created", async () => {
		const cliente = new ClienteFalso(null);
		cliente.errorSubasta = { message: "boom" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await publicarProducto(initialPublicarActionState, formulario());

		expect(estado).toEqual({
			status: "error",
			message: "No pudimos crear la subasta. Intentá de nuevo.",
			fieldErrors: {},
			subastaId: null,
		});
		expect(cliente.borrados).toEqual(["productos:prod-1"]);
	});

	it("keeps validating the form before touching the database", async () => {
		const cliente = new ClienteFalso(null);
		createClientMock.mockResolvedValue(cliente);

		const datos = formulario();
		datos.set("titulo", "");
		const estado = await publicarProducto(initialPublicarActionState, datos);

		expect(estado.status).toBe("error");
		expect(estado.message).toBe("Hay campos que necesitan revisión.");
		expect(cliente.inserts).toEqual([]);
	});

	it("persists the subcategory in the product insert", async () => {
		const cliente = new ClienteFalso(null);
		createClientMock.mockResolvedValue(cliente);

		const estado = await publicarProducto(initialPublicarActionState, formulario());

		expect(estado.status).toBe("success");
		expect(productoInsertado(cliente)).toMatchObject({
			categoria_id: "deportes",
			subcategoria_id: "deportes-bicicletas",
		});
	});

	it("rejects a subcategory from another category without inserting", async () => {
		const cliente = new ClienteFalso(null);
		createClientMock.mockResolvedValue(cliente);

		const datos = formulario();
		datos.set("subcategoriaId", "electronica-celulares");
		const estado = await publicarProducto(initialPublicarActionState, datos);

		expect(estado).toEqual({
			status: "error",
			message: "Hay campos que necesitan revisión.",
			fieldErrors: {
				subcategoriaId: ["La subcategoría no corresponde a la categoría elegida."],
			},
			subastaId: null,
		});
		expect(cliente.inserts).toEqual([]);
		expect(cliente.borrados).toEqual([]);
	});
});
