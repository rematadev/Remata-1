import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReputacionResumen, TiendaPublica } from "@/lib/subastas/types";

const { getTiendaPorSlugMock, getSubastasMock, estaVerificadoMock } = vi.hoisted(() => ({ estaVerificadoMock: vi.fn(async () => false), getTiendaPorSlugMock: vi.fn(), getSubastasMock: vi.fn(async (): Promise<unknown[]> => []) }));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ refresh: vi.fn() }),
	notFound: () => {
		throw new Error("NEXT_NOT_FOUND");
	},
}));
const moderado = vi.hoisted(() => vi.fn(async (): Promise<unknown> => null));
vi.mock("@/lib/perfil-moderado", () => ({ leerPerfilModerado: moderado }));
vi.mock("@/lib/supabase/client", () => ({ createBrowserSupabaseClient: () => null }));
vi.mock("@/lib/subastas/queries", () => ({
	getTiendaPorSlug: getTiendaPorSlugMock,
	getSubastasPorVendedor: getSubastasMock,
	estaVerificado: estaVerificadoMock,
	getReputacion: (usuarioId: string): Promise<ReputacionResumen> =>
		Promise.resolve({
			usuarioId,
			promedioCalificacion: null,
			totalCalificaciones: 0,
			totalVentas: 0,
			totalCompras: 0,
			insignia: "nuevo",
			esVerificado: false,
			calificacionesRecientes: [],
		}),
}));

import TiendaPage from "./page";
import TiendaNoDisponible from "./not-found";
import { MOCK_SUBASTAS } from "@/lib/mocks/data";

const TIENDA: TiendaPublica = {
	slug: "carla-tech",
	vendedor: {
		id: "vend-1",
		nombreCompleto: "Carla Rojas",
		telefono: "+59171234567",
		ciudad: "Santa Cruz de la Sierra",
		zona: "Equipetrol",
	},
	creadaEn: "2026-01-01T00:00:00Z",
};

async function pagina(tienda: TiendaPublica) {
	getTiendaPorSlugMock.mockResolvedValue(tienda);
	return render(
		await TiendaPage({
			params: Promise.resolve({ slug: tienda.slug }),
			searchParams: Promise.resolve({}),
		}),
	);
}

afterEach(() => {
	cleanup();
	getTiendaPorSlugMock.mockReset();
});

describe("/tiendas/[slug] — contacto del vendedor", () => {
	it("shows the phone formatted with a WhatsApp link and the location when the seller shares it", async () => {
		const { container } = await pagina(TIENDA);

		const whatsapp = screen.getByRole("link", { name: /WhatsApp/ });
		expect(whatsapp.getAttribute("href")).toBe("https://wa.me/59171234567");
		expect(screen.getByText("+591 712 345 67")).toBeTruthy();
		expect(screen.getByText("Equipetrol, Santa Cruz de la Sierra")).toBeTruthy();
		expect(container.textContent).not.toContain("@example");
	});

	it("shows nothing about the phone when telefono is null", async () => {
		const { container } = await pagina({
			...TIENDA,
			vendedor: { ...TIENDA.vendedor, telefono: null },
		});

		expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
		expect(container.querySelector('a[href^="https://wa.me"]')).toBeNull();
		expect(container.textContent).not.toContain("+591");
		expect(screen.getByText("Equipetrol, Santa Cruz de la Sierra")).toBeTruthy();
	});

	it("shows only the city when there is no zona, and nothing without ciudad", async () => {
		await pagina({ ...TIENDA, vendedor: { ...TIENDA.vendedor, telefono: null, zona: null } });
		expect(screen.getByText("Santa Cruz de la Sierra")).toBeTruthy();
		cleanup();

		const { container } = await pagina({
			...TIENDA,
			vendedor: { ...TIENDA.vendedor, telefono: null, ciudad: null, zona: null },
		});
		expect(container.querySelector('[data-testid="ubicacion-vendedor"]')).toBeNull();
	});

	it("never shows an email", async () => {
		const { container } = await pagina(TIENDA);

		expect(container.textContent).not.toMatch(/@[^ ]+\.[a-z]{2,}/);
		expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
	});
});

describe("/tiendas/[slug] — subastas en pausa", () => {
	it("keeps a paused auction in the live tab, marked as En pausa", async () => {
		getSubastasMock.mockResolvedValueOnce([{ ...MOCK_SUBASTAS[0], estado: "pausada" }]);
		await pagina(TIENDA);

		expect(screen.getByText("En pausa")).toBeTruthy();
		expect(screen.getByRole("link", { name: /En vivo/ }).textContent).toContain("1");
	});
});

describe("/tiendas/[slug] — identidad comprobada", () => {
	afterEach(cleanup);

	it("muestra Verificado junto al nombre aunque no tenga subastas", async () => {
		estaVerificadoMock.mockResolvedValueOnce(true);
		await pagina(TIENDA);
		expect(screen.getByText("Verificado")).toBeTruthy();
		expect(screen.getByText("Remata comprobó su identidad")).toBeTruthy();
		expect(estaVerificadoMock).toHaveBeenLastCalledWith("vend-1");
	});

	it("no muestra la insignia si la cuenta no está verificada", async () => {
		await pagina(TIENDA);
		expect(screen.queryByText("Verificado")).toBeNull();
	});
});

it("a su dueño le avisa que está oculta", async () => {
	await pagina(TIENDA);
	expect(screen.queryByText("Remata ocultó tu tienda")).toBeNull();
	cleanup();
	moderado.mockResolvedValueOnce({ tienda: { slug: "carla-tech" } });
	await pagina(TIENDA);
	expect(screen.getByText("Remata ocultó tu tienda")).toBeTruthy();
});

it("a quien no la puede leer le dice que no está disponible, sin motivo", async () => {
	getTiendaPorSlugMock.mockResolvedValue(null);
	await expect(TiendaPage({ params: Promise.resolve({ slug: "x" }), searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
	render(<TiendaNoDisponible />);
	expect(screen.getByRole("heading", { name: "Esta tienda no está disponible" })).toBeTruthy();
	expect(screen.getByRole("link", { name: "Ver subastas" }).getAttribute("href")).toBe("/subastas");
});
