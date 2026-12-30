import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { usuarioMock, borradorMock, redirectMock } = vi.hoisted(() => ({
	usuarioMock: vi.fn(),
	borradorMock: vi.fn(),
	redirectMock: vi.fn((destino: string) => {
		throw new Error(`redirect:${destino}`);
	}),
}));

vi.mock("next/navigation", () => ({
	redirect: redirectMock,
	useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/auth/queries/get-current-user", () => ({ getCurrentUser: usuarioMock }));
vi.mock("@/lib/publicar/borradores", () => ({ getBorrador: borradorMock }));
vi.mock("@/lib/publicar/actions", () => ({ publicarProducto: vi.fn(), publicarBorrador: vi.fn() }));

import PublicarPage from "./page";

const conSesion = { status: "authenticated", user: { id: "user-1", profile: { id: "user-1" } } };
const borrador = {
	id: "p1", titulo: "Florero rápido", descripcion: "", categoriaId: "otros", subcategoriaId: "otros-otros",
	condicion: "buen_estado", precioBase: 80, moneda: "BOB", fotos: ["https://picsum.photos/f.jpg"], enLive: false,
};

async function abrir(params: { producto?: string | string[] } = {}) {
	render(await PublicarPage({ searchParams: Promise.resolve(params) }));
}

afterEach(() => {
	cleanup();
	usuarioMock.mockReset();
	borradorMock.mockReset();
});

describe("PublicarPage", () => {
	it("keeps the normal flow without the parameter", async () => {
		usuarioMock.mockResolvedValue(conSesion);
		await abrir();

		expect(screen.getByRole("heading", { name: "Publicar subasta" })).toBeTruthy();
		expect(screen.getByLabelText<HTMLInputElement>("Título del producto").value).toBe("");
		expect(borradorMock).not.toHaveBeenCalled();
	});

	it("prefills the form with the chosen draft and its photo", async () => {
		usuarioMock.mockResolvedValue(conSesion);
		borradorMock.mockResolvedValue({ tipo: "ok", borrador });
		await abrir({ producto: "p1" });

		expect(borradorMock).toHaveBeenCalledWith("user-1", "p1");
		expect(screen.getByLabelText<HTMLInputElement>("Título del producto").value).toBe("Florero rápido");
		expect(screen.getByRole("img", { name: "Foto del producto 1" })).toBeTruthy();
	});

	it("says why a product cannot be published, without a form", async () => {
		usuarioMock.mockResolvedValue(conSesion);
		borradorMock.mockResolvedValue({ tipo: "no_disponible", mensaje: "Este producto ya se vendió." });
		await abrir({ producto: "p1" });

		expect(screen.getByRole("alert").textContent).toContain("Este producto ya se vendió.");
		expect(screen.queryByText(/entra en subasta/)).toBeNull();
		expect(screen.queryByLabelText("Título del producto")).toBeNull();
		expect(screen.getByRole("link", { name: "Ir a Mis publicaciones" }).getAttribute("href")).toBe("/mis-subastas");
	});

	it("shows a read failure as an error", async () => {
		usuarioMock.mockResolvedValue(conSesion);
		borradorMock.mockResolvedValue({ tipo: "error" });
		await abrir({ producto: "p1" });

		expect(screen.getByRole("alert").textContent).toContain("No pudimos cargar el producto. Recargá la página.");
		expect(screen.queryByLabelText("Título del producto")).toBeNull();
	});

	it("comes back to the same product after signing in", async () => {
		usuarioMock.mockResolvedValue({ status: "anonymous", user: null });

		await expect(abrir({ producto: "p1" })).rejects.toThrow(
			"redirect:/auth?redirect=%2Fpublicar%3Fproducto%3Dp1",
		);
		await expect(abrir()).rejects.toThrow("redirect:/auth?redirect=/publicar");
	});
});
