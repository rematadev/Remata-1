import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/publicar/actions", () => ({
	publicarProducto: vi.fn(),
}));

import { PublicarForm } from "./publicar-form";

afterEach(() => {
	cleanup();
});

describe("PublicarForm", () => {
	it("requires the increment in steps of Bs 10 starting at 10", () => {
		const { container } = render(<PublicarForm />);
		const incremento = container.querySelector<HTMLInputElement>(
			'input[name="incrementoMinimo"]',
		);

		expect(incremento?.getAttribute("min")).toBe("10");
		expect(incremento?.getAttribute("step")).toBe("10");
		expect(incremento?.value).toBe("10");
	});

	it("keeps the precio base input stepping by Bs 1", () => {
		const { container } = render(<PublicarForm />);
		const precio = container.querySelector<HTMLInputElement>(
			'input[name="precioBase"]',
		);

		expect(precio?.getAttribute("min")).toBe("1");
		expect(precio?.getAttribute("step")).toBe("1");
	});

	it("keeps the subcategory select disabled until a category is chosen", () => {
		render(<PublicarForm />);
		const sub = screen.getByLabelText<HTMLSelectElement>("Subcategoría");

		expect(sub.name).toBe("subcategoriaId");
		expect(sub.disabled).toBe(true);
		expect(sub.required).toBe(true);
		expect(sub.options[0]?.textContent).toBe("Elegí primero una categoría");
	});

	it("lists the chosen category's subcategories", () => {
		render(<PublicarForm />);
		const cat = screen.getByLabelText<HTMLSelectElement>("Categoría");
		fireEvent.change(cat, { target: { value: "electronica" } });
		const sub = screen.getByLabelText<HTMLSelectElement>("Subcategoría");

		expect(sub.disabled).toBe(false);
		const opciones = Array.from(sub.options).map((o) => o.textContent);
		expect(opciones).toContain("Celulares");
		expect(opciones).not.toContain("Muebles");
	});

	it("clears the subcategory when the category changes", () => {
		render(<PublicarForm />);
		const cat = screen.getByLabelText<HTMLSelectElement>("Categoría");
		fireEvent.change(cat, { target: { value: "electronica" } });
		const sub = screen.getByLabelText<HTMLSelectElement>("Subcategoría");
		fireEvent.change(sub, { target: { value: "electronica-celulares" } });
		expect(sub.value).toBe("electronica-celulares");

		fireEvent.change(cat, { target: { value: "hogar" } });

		expect(screen.getByLabelText<HTMLSelectElement>("Subcategoría").value).toBe("");
	});

	it("shows the prohibited-items notice", () => {
		render(<PublicarForm />);

		expect(
			screen.getByText(
				"No se permiten animales, plantas ni nada vivo. Autos y motos todavía no.",
			),
		).toBeTruthy();
	});
});
