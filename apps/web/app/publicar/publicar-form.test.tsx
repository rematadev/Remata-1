import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
}));

const { publicarBorradorMock } = vi.hoisted(() => ({ publicarBorradorMock: vi.fn() }));

vi.mock("@/lib/publicar/actions", () => ({
	publicarProducto: vi.fn(),
	publicarBorrador: publicarBorradorMock,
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
const borrador = {
	id: "p1",
	titulo: "Florero rápido",
	descripcion: "",
	categoriaId: "otros",
	subcategoriaId: "otros-otros",
	condicion: "buen_estado" as const,
	precioBase: 80,
	foto: "https://picsum.photos/f.jpg",
};

describe("PublicarForm with a draft", () => {
	it("starts with the product's data", () => {
		const { container } = render(<PublicarForm borrador={borrador} />);
		const valor = (nombre: string) =>
			container.querySelector<HTMLInputElement>(`[name="${nombre}"]`)?.value;

		expect(valor("productoId")).toBe("p1");
		expect(valor("titulo")).toBe("Florero rápido");
		expect(valor("descripcion")).toBe("");
		expect(valor("categoriaId")).toBe("otros");
		expect(valor("subcategoriaId")).toBe("otros-otros");
		expect(valor("condicion")).toBe("buen_estado");
		expect(valor("precioBase")).toBe("80");
		expect(valor("incrementoMinimo")).toBe("10");
		expect(valor("duracion")).toBe("1d");
		expect(screen.getByRole("img", { name: "Florero rápido" })).toBeTruthy();
	});

	it("publishes through the draft action and keeps what was typed after an error", async () => {
		publicarBorradorMock.mockResolvedValue({
			status: "error",
			message: "El producto está en un live.",
			fieldErrors: {},
			subastaId: null,
		});
		const { container } = render(<PublicarForm borrador={borrador} />);
		const descripcion = screen.getByLabelText<HTMLTextAreaElement>("Descripción");
		const categoria = screen.getByLabelText<HTMLSelectElement>("Categoría");
		fireEvent.change(descripcion, { target: { value: "Sin golpes ni rajaduras." } });
		fireEvent.change(categoria, { target: { value: "hogar" } });

		fireEvent.submit(container.querySelector("form")!);

		await screen.findByText("El producto está en un live.");
		const enviado = publicarBorradorMock.mock.calls[0]![1] as FormData;
		expect(enviado.get("productoId")).toBe("p1");
		expect(enviado.get("descripcion")).toBe("Sin golpes ni rajaduras.");
		expect(descripcion.value).toBe("Sin golpes ni rajaduras.");
		expect(categoria.value).toBe("hogar");
	});

	it("has no hidden product id in the normal flow", () => {
		const { container } = render(<PublicarForm />);

		expect(container.querySelector('[name="productoId"]')).toBeNull();
		expect(screen.queryByRole("img")).toBeNull();
	});
});
