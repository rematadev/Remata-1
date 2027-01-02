import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrentUserLookup, UserProfile } from "@/lib/types/auth";

const { getCurrentUserMock, redirectMock } = vi.hoisted(() => ({
	getCurrentUserMock: vi.fn(),
	redirectMock: vi.fn((destino: string) => {
		throw new Error(`NEXT_REDIRECT ${destino}`);
	}),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
	redirect: redirectMock,
}));
vi.mock("@/lib/auth/queries/get-current-user", () => ({ getCurrentUser: getCurrentUserMock }));
vi.mock("@/lib/subastas/queries", () => ({
	getVendedorStats: () =>
		Promise.resolve({
			subastasActivas: 1,
			subastasFinalizadas: 2,
			subastasCanceladas: 0,
			ingresosTotales: 0,
			totalPujas: 3,
		}),
	getTiendaPorSlug: () => Promise.resolve({ creadaEn: "2026-03-01T02:00:00Z" }),
}));
const moderado = vi.hoisted(() => vi.fn(async (): Promise<unknown> => null));
vi.mock("@/lib/perfil-moderado", () => ({ leerPerfilModerado: moderado }));
vi.mock("@/lib/tienda/crear-tienda", () => ({ crearTienda: vi.fn() }));
vi.mock("@/lib/auth/actions/update-store", () => ({ updateStore: vi.fn() }));
vi.mock("@/lib/auth/actions/check-store-slug", () => ({ checkStoreSlugAvailability: vi.fn() }));

import EditarTiendaPage from "./page";

const PERFIL: UserProfile = {
	id: "user-1",
	phone: "71234567",
	fullName: "Diego Suárez",
	nombre: "Diego",
	apellido: "Suárez",
	email: "diego@example.com",
	ciudad: null,
	zona: null,
	mostrarTelefono: false,
	storeSlug: null,
};

function sesion(perfil: Partial<UserProfile> = {}): CurrentUserLookup {
	return {
		status: "authenticated",
		message: null,
		user: { id: "user-1", phone: "71234567", profile: { ...PERFIL, ...perfil } },
	};
}

function pagina(params: Record<string, string> = {}) {
	return EditarTiendaPage({ searchParams: Promise.resolve(params) });
}

afterEach(() => {
	cleanup();
	getCurrentUserMock.mockReset();
	redirectMock.mockClear();
});

describe("/tienda/editar", () => {
	it.each([
		[false, "Cuando la cambies, Remata la revisa antes de mostrarla."],
		[true, "Remata la va a revisar."],
	])("tienda oculta (ya cambiada: %s)", async (porRevisar, texto) => {
		getCurrentUserMock.mockResolvedValue(sesion({ storeSlug: "diego" }));
		moderado.mockResolvedValueOnce({ tienda: { motivo: "Marca ajena", slug: "diego", por_revisar: porRevisar } });

		render(await pagina());

		expect(screen.getByRole("heading", { name: "Remata ocultó tu tienda" })).toBeTruthy();
		expect(screen.getByText("“Marca ajena”")).toBeTruthy();
		expect(screen.getByText(texto)).toBeTruthy();
		expect(screen.getByLabelText("Nueva dirección de tu tienda")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Guardar la dirección" })).toBeTruthy();
	});

	it("offers to create the store, explaining it is optional, when the user has none", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());

		render(await pagina());

		expect(screen.getByRole("heading", { name: "Crear mi tienda" })).toBeTruthy();
		expect(screen.getByText(/podés publicar subastas sin una/i)).toBeTruthy();
		expect(screen.getByText(/página pública en \/tiendas\/tu-nombre-corto/)).toBeTruthy();
		expect(screen.getByLabelText("Nombre corto de tu tienda")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Crear mi tienda" })).toBeTruthy();
		expect(screen.getByRole("link", { name: "Ahora no" }).getAttribute("href")).toBe("/subastas");
		expect(screen.queryByRole("link", { name: "Panel de ventas" })).toBeNull();
	});

	it("sends 'Ahora no' back to a safe redirect target", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());

		render(await pagina({ redirect: "/publicar" }));

		expect(screen.getByRole("link", { name: "Ahora no" }).getAttribute("href")).toBe("/publicar");
	});

	it("ignores an unsafe redirect target for 'Ahora no'", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());

		render(await pagina({ redirect: "https://malo.example" }));

		expect(screen.getByRole("link", { name: "Ahora no" }).getAttribute("href")).toBe("/subastas");
	});

	it("shows the edit view with links to the public store and the sales panel", async () => {
		getCurrentUserMock.mockResolvedValue(sesion({ storeSlug: "diego-shop" }));

		render(await pagina());

		expect(screen.getByRole("heading", { name: "Mi tienda" })).toBeTruthy();
		expect(screen.getByLabelText("URL de tu tienda")).toHaveProperty("value", "diego-shop");
		expect(screen.getByRole("link", { name: "Ver mi tienda pública" }).getAttribute("href")).toBe(
			"/tiendas/diego-shop",
		);
		expect(screen.getByRole("link", { name: "Panel de ventas" }).getAttribute("href")).toBe("/vender");
		expect(screen.queryByRole("button", { name: "Crear mi tienda" })).toBeNull();
		expect(screen.queryByRole("status")).toBeNull();
		// Las 2:00 UTC del 1 de marzo todavía son febrero en Bolivia.
		expect(screen.getByText(/Miembro desde febrero/)).toBeTruthy();
	});

	it("confirms a newly created store", async () => {
		getCurrentUserMock.mockResolvedValue(sesion({ storeSlug: "diego-shop" }));

		render(await pagina({ creada: "1" }));

		expect(screen.getByRole("status").textContent).toBe("Tu tienda quedó creada.");
	});

	it("says the existing auctions now appear in the new store", async () => {
		getCurrentUserMock.mockResolvedValue(sesion({ storeSlug: "diego-shop" }));

		render(await pagina({ creada: "1", vinculadas: "1" }));

		expect(screen.getByRole("status").textContent).toBe(
			"Tu tienda quedó creada. Tus subastas ya aparecen en ella.",
		);
	});

	it("sends a visitor to sign in", async () => {
		getCurrentUserMock.mockResolvedValue({ status: "anonymous", user: null, message: null });

		await expect(pagina()).rejects.toThrow("NEXT_REDIRECT");
		expect(redirectMock.mock.calls).toEqual([["/auth?redirect=/tienda/editar"]]);
	});
});
