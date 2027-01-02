import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { publicarBorrador, publicarProducto } from "./actions";
import { initialPublicarActionState } from "./action-state";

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
	datos.append("fotos", "user-1/a.jpg");
	datos.append("fotos", "https://x.supabase.co/b.jpg");
	return datos;
}

afterEach(() => {
	createClientMock.mockReset();
});

function clienteRpc(respuesta: { data: unknown; error: { code: string; hint?: string } | null }, user: object | null = { id: "user-1" }) {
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
			p_fotos: ["user-1/a.jpg", "https://x.supabase.co/b.jpg"],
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
			{ ...error("El producto está en un live."), codigo: "PRODUCTO_EN_LIVE" },
		);
	});

	it("explains that Remata already corrected the draft", async () => {
		clienteRpc({ data: null, error: { code: "42501", hint: "CORREGIDA_POR_REMATA" } });

		const estado = await publicarBorrador(initialPublicarActionState, formularioBorrador());

		expect(estado.status).toBe("error");
		expect(estado.message).toContain("Remata corrigió esta publicación");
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

describe("publicarProducto", () => {
	it("creates product and auction in one call, with the form's product id and photo order", async () => {
		const rpc = clienteRpc({ data: { ok: true, subasta_id: "sub-1" }, error: null });

		const estado = await publicarProducto(initialPublicarActionState, formularioBorrador());

		expect(estado).toEqual({ status: "success", message: "¡Tu subasta está en vivo!", fieldErrors: {}, subastaId: "sub-1" });
		expect(rpc).toHaveBeenCalledTimes(1);
		expect(rpc).toHaveBeenCalledWith("publicar_subasta", expect.objectContaining({
			p_producto_id: "prod-9",
			p_subcategoria_id: "deportes-bicicletas",
			p_precio: 1000,
			p_fotos: ["user-1/a.jpg", "https://x.supabase.co/b.jpg"],
		}));
	});

	it.each([
		[0, "Agregá al menos una foto."],
		[7, "Podés subir hasta 6 fotos."],
	])("rejects %i photos without calling the database", async (cantidad, mensaje) => {
		const rpc = clienteRpc({ data: null, error: null });
		const datos = formularioBorrador();
		datos.delete("fotos");
		for (let i = 0; i < cantidad; i++) datos.append("fotos", `user-1/${i}.jpg`);

		for (const accion of [publicarProducto, publicarBorrador]) {
			const estado = await accion(initialPublicarActionState, datos);
			expect(estado.fieldErrors.fotos).toEqual([mensaje]);
			expect(estado.status).toBe("error");
		}
		expect(rpc).not.toHaveBeenCalled();
	});

	it("keeps validating the form before touching the database", async () => {
		const rpc = clienteRpc({ data: null, error: null });
		const datos = formularioBorrador();
		datos.set("subcategoriaId", "electronica-celulares");

		const estado = await publicarProducto(initialPublicarActionState, datos);

		expect(estado.fieldErrors.subcategoriaId).toEqual(["La subcategoría no corresponde a la categoría elegida."]);
		expect(rpc).not.toHaveBeenCalled();
	});

	it("passes on the refusal and its code", async () => {
		clienteRpc({ data: { ok: false, codigo: "FOTO_INVALIDA", error: "Volvé a subir la foto." }, error: null });

		expect(await publicarProducto(initialPublicarActionState, formularioBorrador())).toEqual(
			{ ...error("Volvé a subir la foto."), codigo: "FOTO_INVALIDA" },
		);
	});
});
