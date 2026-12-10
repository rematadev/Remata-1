import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
	usePathname: () => "/subastas",
	useSearchParams: () => new URLSearchParams("calificacion=4"),
}));

import { SubastasSidebar } from "./subastas-sidebar";

afterEach(cleanup);

describe("SubastasSidebar filtro de calificación", () => {
	it("distingue estrellas llenas y vacías por glifo y estado, y atenúa las vacías en la fila activa", () => {
		const { container } = render(<SubastasSidebar categorias={[]} />);
		const llenas = container.querySelectorAll('[data-estado="llena"]');
		const vacias = container.querySelectorAll('[data-estado="vacia"]');
		expect(llenas.length).toBeGreaterThan(0);
		expect(vacias.length).toBeGreaterThan(0);
		expect(llenas[0]?.textContent).toBe("★");
		expect(vacias[0]?.textContent).toBe("☆");
		const filaActiva = container.querySelector("button[class*='data-estado=vacia']");
		expect(filaActiva?.className).toContain("opacity-60");
		expect(screen.getAllByText("4 de 5 estrellas").length).toBeGreaterThan(0);
	});
});
