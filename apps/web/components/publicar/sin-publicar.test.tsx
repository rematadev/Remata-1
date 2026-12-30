import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { getBorradoresMock } = vi.hoisted(() => ({ getBorradoresMock: vi.fn() }));

vi.mock("@/lib/publicar/borradores", () => ({ getBorradores: getBorradoresMock }));

import { SinPublicar } from "./sin-publicar";

const borrador = {
	id: "p1", titulo: "Florero rápido", descripcion: "", categoriaId: "otros", subcategoriaId: "otros-otros",
	condicion: "buen_estado", precioBase: 80, moneda: "BOB", fotos: ["https://picsum.photos/f.jpg"], enLive: false,
};

async function mostrar(resultado: unknown) {
	getBorradoresMock.mockResolvedValue(resultado);
	return render(<>{await SinPublicar({ userId: "user-1" })}</>);
}

afterEach(() => {
	cleanup();
	getBorradoresMock.mockReset();
});

describe("SinPublicar", () => {
	it("shows photo, title, price, state and the Subastar link for the user's drafts", async () => {
		await mostrar({ tipo: "ok", borradores: [borrador] });

		expect(getBorradoresMock).toHaveBeenCalledWith("user-1");
		expect(screen.getByRole("heading", { name: "Sin publicar" })).toBeTruthy();
		expect(screen.getByRole("img", { name: "Florero rápido" })).toBeTruthy();
		expect(screen.getByText("Florero rápido")).toBeTruthy();
		expect(screen.getByText(/Bs\s*80/)).toBeTruthy();
		expect(screen.getByText("Todavía sin subastar")).toBeTruthy();
		const enlace = screen.getByRole("link", { name: "Subastar Florero rápido" });
		expect(enlace.getAttribute("href")).toBe("/publicar?producto=p1");
		expect(enlace.textContent).toBe("Subastar");
	});

	it("explains instead of offering the button when the product is in a current live", async () => {
		await mostrar({ tipo: "ok", borradores: [{ ...borrador, enLive: true, fotos: [] }] });

		expect(screen.getByText("Está en un live. Podés subastarlo cuando termine.")).toBeTruthy();
		expect(screen.queryByRole("link")).toBeNull();
		expect(screen.queryByRole("img")).toBeNull();
	});

	it("renders nothing when there are no drafts", async () => {
		const { container } = await mostrar({ tipo: "ok", borradores: [] });

		expect(container.innerHTML).toBe("");
	});

	it("shows an error when the read fails", async () => {
		await mostrar({ tipo: "error" });

		expect(screen.getByRole("alert").textContent).toBe(
			"No pudimos cargar tus productos sin publicar. Recargá la página.",
		);
	});
});
