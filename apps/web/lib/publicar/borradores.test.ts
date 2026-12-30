// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { getBorrador, getBorradores } from "./borradores";
import { clienteFalso, datos, ID } from "./borradores.test-helper";

afterEach(() => {
	createClientMock.mockReset();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe("getBorradores", () => {
	it("lists the user's own drafts that never had an auction, marking those in a current live", async () => {
		createClientMock.mockResolvedValue(clienteFalso(datos()));

		expect(await getBorradores("user-1")).toEqual({
			tipo: "ok",
			borradores: [
				{
					id: ID.libre, titulo: "Florero rápido", descripcion: "", categoriaId: "otros",
					subcategoriaId: "otros-otros", condicion: "buen_estado", precioBase: 80, moneda: "BOB",
					fotos: ["https://picsum.photos/florero.jpg"], enLive: false,
				},
				expect.objectContaining({ id: ID.enLive, enLive: true, fotos: [] }),
			],
		});
	});

	it.each([
		["6 days minus a second", 6 * 86_400 - 1, undefined],
		["6 days", 6 * 86_400, "2027-01-02T12:00:00.000Z"],
	])("warns about archiving after %s without activity", async (_caso, segundos, seArchivaEn) => {
		vi.useFakeTimers({ now: new Date("2027-01-01T12:00:00Z") });
		const tablas = datos();
		const actividad_en = new Date(Date.now() - segundos * 1000).toISOString();
		tablas.productos = tablas.productos!.map((p) => ({ ...p, actividad_en }));
		createClientMock.mockResolvedValue(clienteFalso(tablas));

		const resultado = await getBorradores("user-1");
		vi.useRealTimers();

		const [libre, enLive] = resultado.tipo === "ok" ? resultado.borradores : [];
		expect(libre!.seArchivaEn).toBe(seArchivaEn);
		expect(enLive!.seArchivaEn).toBeUndefined();
	});

	it("returns an empty list when there are no drafts", async () => {
		createClientMock.mockResolvedValue(clienteFalso({ ...datos(), productos: [] }));

		expect(await getBorradores("user-1")).toEqual({ tipo: "ok", borradores: [] });
	});

	it.each(["productos", "subastas", "lives", "live_productos"])(
		"reports an error when reading %s fails",
		async (tabla) => {
			vi.spyOn(console, "error").mockImplementation(() => {});
			createClientMock.mockResolvedValue(clienteFalso(datos(), tabla));

			expect(await getBorradores("user-1")).toEqual({ tipo: "error" });
		},
	);

	it("shows sample drafts without Supabase outside production only", async () => {
		createClientMock.mockResolvedValue(null);

		const dev = await getBorradores("user-1");
		expect(dev.tipo === "ok" && dev.borradores.length).toBeGreaterThan(0);

		vi.stubEnv("NODE_ENV", "production");
		expect(await getBorradores("user-1")).toEqual({ tipo: "error" });
	});
});

describe("getBorrador", () => {
	it("returns a draft that can be auctioned", async () => {
		createClientMock.mockResolvedValue(clienteFalso(datos()));

		expect(await getBorrador("user-1", ID.libre)).toEqual({
			tipo: "ok",
			borrador: expect.objectContaining({ id: ID.libre, titulo: "Florero rápido" }),
		});
	});

	it.each([
		["someone else's product", ID.ajeno, "No encontramos ese producto entre los tuyos."],
		["a missing product", "00000000-0000-0000-0000-000000000999", "No encontramos ese producto entre los tuyos."],
		["a malformed id", "abc", "No encontramos ese producto entre los tuyos."],
		["a product that already had an auction", ID.subastado, "Este producto ya tuvo una subasta."],
		["a sold product", ID.vendido, "Este producto ya se vendió."],
		["a reserved product", ID.reservado, "El producto está reservado en un live."],
		["an archived product", ID.archivado, "Este producto ya no se puede publicar."],
		["a product in a current live", ID.enLive, "El producto está en un live. Podés subastarlo cuando termine."],
	])("explains why %s cannot be published", async (_caso, id, mensaje) => {
		createClientMock.mockResolvedValue(clienteFalso(datos()));

		expect(await getBorrador("user-1", id)).toEqual({ tipo: "no_disponible", mensaje });
	});

	it.each(["productos", "subastas", "lives", "live_productos"])(
		"treats a failed read of %s as an error, not as not found",
		async (tabla) => {
			vi.spyOn(console, "error").mockImplementation(() => {});
			createClientMock.mockResolvedValue(clienteFalso(datos(), tabla));

			expect(await getBorrador("user-1", ID.libre)).toEqual({ tipo: "error" });
		},
	);

	it("finds sample drafts without Supabase outside production only", async () => {
		createClientMock.mockResolvedValue(null);
		const lista = await getBorradores("user-1");
		const id = lista.tipo === "ok" ? lista.borradores[0]!.id : "";

		expect((await getBorrador("user-1", id)).tipo).toBe("ok");

		vi.stubEnv("NODE_ENV", "production");
		expect(await getBorrador("user-1", id)).toEqual({ tipo: "error" });
	});
});
