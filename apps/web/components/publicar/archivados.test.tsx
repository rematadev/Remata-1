import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { getArchivadosMock, recuperarMock } = vi.hoisted(() => ({ getArchivadosMock: vi.fn(), recuperarMock: vi.fn() }));

vi.mock("@/lib/publicar/archivados", () => ({ getArchivados: getArchivadosMock }));
vi.mock("@/lib/publicar/recuperar", () => ({ recuperarProducto: recuperarMock }));

import { Archivados } from "./archivados";

async function mostrar(resultado: unknown) {
	getArchivadosMock.mockResolvedValue(resultado);
	return render(<>{await Archivados({ userId: "user-1" })}</>);
}

afterEach(() => {
	cleanup();
	getArchivadosMock.mockReset();
	recuperarMock.mockReset();
});

describe("Archivados", () => {
	it("renders nothing without archived products", async () => {
		const { container } = await mostrar([]);
		expect(container.innerHTML).toBe("");
	});

	it("shows an error when the list cannot be read", async () => {
		await mostrar(null);
		expect(screen.getByRole("alert").textContent).toContain("No pudimos cargar");
	});

	it("recovers a product", async () => {
		recuperarMock.mockResolvedValue({ error: null });
		await mostrar([{ id: "p1", titulo: "Florero" }]);
		fireEvent.click(screen.getByRole("button", { name: "Recuperar Florero" }));
		await vi.waitFor(() => expect(recuperarMock).toHaveBeenCalledWith("p1"));
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it.each([
		["the database refuses", () => recuperarMock.mockResolvedValue({ error: "Tu cuenta está suspendida." }), "Tu cuenta está suspendida."],
		["the request fails", () => recuperarMock.mockRejectedValue(new Error("red")), "Revisá tu conexión"],
	])("shows why it failed when %s", async (_caso, preparar, texto) => {
		preparar();
		await mostrar([{ id: "p1", titulo: "Florero" }]);
		fireEvent.click(screen.getByRole("button", { name: "Recuperar Florero" }));
		expect((await screen.findByRole("alert")).textContent).toContain(texto);
	});
});
