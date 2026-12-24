import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { publicarBorrador, publicarProducto } from "./actions";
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
function clienteRpc(respuesta: { data: unknown; error: { code: string } | null }, user: object | null = { id: "user-1" }) {
	const rpc = vi.fn(() => Promise.resolve(respuesta));
	createClientMock.mockResolvedValue({
		auth: { getUser: () => Promise.resolve({ data: { user }, error: null }) },
		rpc,
	});
	return rpc;
}

function formularioBorrador(): FormData {
	const datos = formulario();
	datos.set("productoId", "prod-9");
	return datos;
}

const error = (message: string) => ({ status: "error", message, fieldErrors: {}, subastaId: null });

describe("publicarBorrador", () => {
	it("publishes through the database function, sending no dates", async () => {
		const rpc = clienteRpc({ data: { ok: true, subasta_id: "sub-9" }, error: null });

		const estado = await publicarBorrador(initialPublicarActionState, formularioBorrador());

		expect(estado).toEqual({
			status: "success",
			message: "¡Tu subasta está en vivo!",
			fieldErrors: {},
			subastaId: "sub-9",
		});
		expect(rpc).toHaveBeenCalledWith("publicar_borrador", {
			p_producto_id: "prod-9",
			p_titulo: "Bicicleta de montaña",
			p_descripcion: "Rodado 29, poco uso, frenos recién cambiados.",
			p_categoria_id: "deportes",
			p_subcategoria_id: "deportes-bicicletas",
			p_condicion: "buen_estado",
			p_precio: 1000,
			p_incremento: 50,
			p_duracion: "1d",
		});
	});

	it("validates the form like the normal flow, without calling the database", async () => {
		const rpc = clienteRpc({ data: null, error: null });
		const datos = formularioBorrador();
		datos.set("titulo", "");

		const estado = await publicarBorrador(initialPublicarActionState, datos);

		expect(estado.message).toBe("Hay campos que necesitan revisión.");
		expect(estado.fieldErrors.titulo).toBeTruthy();
		expect(rpc).not.toHaveBeenCalled();
	});

	it("shows the database refusal", async () => {
		clienteRpc({ data: { ok: false, codigo: "PRODUCTO_EN_LIVE", error: "El producto está en un live." }, error: null });

		expect(await publicarBorrador(initialPublicarActionState, formularioBorrador())).toEqual(
			error("El producto está en un live."),
		);
	});

	it("does not leak a failed call", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		clienteRpc({ data: null, error: { code: "XX000" } });

		expect(await publicarBorrador(initialPublicarActionState, formularioBorrador())).toEqual(
			error("No pudimos publicar el producto. Intentá de nuevo."),
		);
		expect(log).toHaveBeenCalledWith("publicarBorrador: falló publicar_borrador", "XX000");
		log.mockRestore();
	});

	it("requires a session and Supabase", async () => {
		const rpc = clienteRpc({ data: null, error: null }, null);
		expect(await publicarBorrador(initialPublicarActionState, formularioBorrador())).toEqual(
			error("Necesitás iniciar sesión para publicar."),
		);
		expect(rpc).not.toHaveBeenCalled();

		createClientMock.mockResolvedValue(null);
		expect(await publicarBorrador(initialPublicarActionState, formularioBorrador())).toEqual(
			error("No hay conexión con Supabase en este entorno."),
		);
	});
});
