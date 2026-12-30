import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
}));

const { publicarBorradorMock, publicarProductoMock, subirMock, prepararMock } = vi.hoisted(() => ({
	publicarBorradorMock: vi.fn(), publicarProductoMock: vi.fn(), subirMock: vi.fn(), prepararMock: vi.fn(),
}));

vi.mock("@/lib/publicar/actions", () => ({
	publicarProducto: publicarProductoMock,
	publicarBorrador: publicarBorradorMock,
}));
vi.mock("@/lib/lives/carga-rapida/imagen", () => ({ prepararArchivo: prepararMock }));
vi.mock("@/lib/lives/carga-rapida/servicios", () => ({ crearServicios: () => ({ subir: subirMock }) }));

import { PublicarForm } from "./publicar-form";

beforeEach(() => {
	let n = 0;
	URL.createObjectURL = vi.fn(() => `blob:${n++}`);
	URL.revokeObjectURL = vi.fn();
	publicarBorradorMock.mockReset();
	publicarProductoMock.mockReset();
	subirMock.mockReset().mockResolvedValue({ ok: true });
	prepararMock.mockReset().mockImplementation(async () => ({ ok: true, foto: new Blob(["jpg"], { type: "image/jpeg" }) }));
});

afterEach(() => {
	cleanup();
});

describe("PublicarForm", () => {
	it("requires the increment in steps of Bs 10 starting at 10", () => {
		const { container } = render(<PublicarForm usuarioId="u1" />);
		const incremento = container.querySelector<HTMLInputElement>(
			'input[name="incrementoMinimo"]',
		);

		expect(incremento?.getAttribute("min")).toBe("10");
		expect(incremento?.getAttribute("step")).toBe("10");
		expect(incremento?.value).toBe("10");
	});

	it("keeps the precio base input stepping by Bs 1", () => {
		const { container } = render(<PublicarForm usuarioId="u1" />);
		const precio = container.querySelector<HTMLInputElement>(
			'input[name="precioBase"]',
		);

		expect(precio?.getAttribute("min")).toBe("1");
		expect(precio?.getAttribute("step")).toBe("1");
	});

	it("keeps the subcategory select disabled until a category is chosen", () => {
		render(<PublicarForm usuarioId="u1" />);
		const sub = screen.getByLabelText<HTMLSelectElement>("Subcategoría");

		expect(sub.name).toBe("subcategoriaId");
		expect(sub.disabled).toBe(true);
		expect(sub.required).toBe(true);
		expect(sub.options[0]?.textContent).toBe("Elegí primero una categoría");
	});

	it("lists the chosen category's subcategories", () => {
		render(<PublicarForm usuarioId="u1" />);
		const cat = screen.getByLabelText<HTMLSelectElement>("Categoría");
		fireEvent.change(cat, { target: { value: "electronica" } });
		const sub = screen.getByLabelText<HTMLSelectElement>("Subcategoría");

		expect(sub.disabled).toBe(false);
		const opciones = Array.from(sub.options).map((o) => o.textContent);
		expect(opciones).toContain("Celulares");
		expect(opciones).not.toContain("Muebles");
	});

	it("clears the subcategory when the category changes", () => {
		render(<PublicarForm usuarioId="u1" />);
		const cat = screen.getByLabelText<HTMLSelectElement>("Categoría");
		fireEvent.change(cat, { target: { value: "electronica" } });
		const sub = screen.getByLabelText<HTMLSelectElement>("Subcategoría");
		fireEvent.change(sub, { target: { value: "electronica-celulares" } });
		expect(sub.value).toBe("electronica-celulares");

		fireEvent.change(cat, { target: { value: "hogar" } });

		expect(screen.getByLabelText<HTMLSelectElement>("Subcategoría").value).toBe("");
	});

	it("shows the prohibited-items notice", () => {
		render(<PublicarForm usuarioId="u1" />);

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
	fotos: ["https://picsum.photos/f.jpg"],
};

describe("PublicarForm with a draft", () => {
	it("starts with the product's data", () => {
		const { container } = render(<PublicarForm usuarioId="u1" borrador={borrador} />);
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
		expect(screen.getByRole("img", { name: "Foto del producto 1" }).getAttribute("src")).toBe(borrador.fotos[0]);
	});

	it("publishes through the draft action and keeps what was typed after an error", async () => {
		publicarBorradorMock.mockResolvedValue({
			status: "error",
			message: "El producto está en un live.",
			fieldErrors: {},
			subastaId: null,
		});
		const { container } = render(<PublicarForm usuarioId="u1" borrador={borrador} />);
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
		const { container } = render(<PublicarForm usuarioId="u1" />);

		expect(container.querySelector('[name="productoId"]')).toBeNull();
		expect(screen.queryByRole("img")).toBeNull();
	});
});

const archivo = (n: string) => new File([n], `${n}.png`, { type: "image/png" });
const elegir = async (cantidad: number) => {
	fireEvent.change(screen.getByLabelText("Galería: Foto del producto"), {
		target: { files: Array.from({ length: cantidad }, (_, i) => archivo(String(i))) },
	});
	await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(cantidad));
};
const publicar = () => fireEvent.click(screen.getByRole("button", { name: "Publicar subasta" }));
const fallo = (message: string, codigo?: string) => ({ status: "error", message, codigo, fieldErrors: {}, subastaId: null });
const enviado = (llamada: number) => publicarProductoMock.mock.calls[llamada]![1] as FormData;

describe("PublicarForm photos", () => {
	it("asks for a photo next to the photos and focuses there, without sending", () => {
		render(<PublicarForm usuarioId="u1" />);
		publicar();

		expect(screen.getByRole("alert").textContent).toBe("Agregá al menos una foto.");
		expect(document.activeElement).toBe(screen.getByLabelText("Cámara: Foto del producto"));
		expect(publicarProductoMock).not.toHaveBeenCalled();
		expect(subirMock).not.toHaveBeenCalled();
	});

	it("uploads on publish in the chosen order and keeps everything after an error", async () => {
		publicarProductoMock.mockResolvedValue(fallo("No pudimos publicar el producto. Intentá de nuevo."));
		render(<PublicarForm usuarioId="u1" />);
		fireEvent.change(screen.getByLabelText("Título del producto"), { target: { value: "Florero azul" } });
		await elegir(2);
		expect(subirMock).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Usar como portada la foto del producto 2" }));
		expect(screen.getByRole("img", { name: "Foto del producto 1" }).getAttribute("src")).toBe("blob:1");
		expect(document.activeElement?.textContent).toBe("Portada");

		publicar();
		await screen.findByText("No pudimos publicar el producto. Intentá de nuevo.");
		publicar();
		await waitFor(() => expect(publicarProductoMock).toHaveBeenCalledTimes(2));

		expect(subirMock).toHaveBeenCalledTimes(2);
		expect(enviado(0).getAll("fotos")).toEqual(subirMock.mock.calls.map((c) => c[0]));
		expect(subirMock.mock.calls[0]![0]).toMatch(/^u1\/[0-9a-f-]{36}\.jpg$/);
		expect(enviado(0).get("productoId")).toMatch(/^[0-9a-f-]{36}$/);
		expect(enviado(1).get("productoId")).toBe(enviado(0).get("productoId"));
		expect(enviado(1).getAll("fotos")).toEqual(enviado(0).getAll("fotos"));
		expect(screen.getByLabelText<HTMLInputElement>("Título del producto").value).toBe("Florero azul");
		expect(screen.getAllByRole("img")).toHaveLength(2);
	});

	it("keeps what was uploaded when another upload fails", async () => {
		publicarProductoMock.mockResolvedValue(fallo("x"));
		subirMock.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: "No pudimos subir la foto. Intentá de nuevo." });
		render(<PublicarForm usuarioId="u1" />);
		await elegir(2);
		publicar();
		expect((await screen.findByRole("alert")).textContent).toBe("No pudimos subir la foto. Intentá de nuevo.");
		expect(publicarProductoMock).not.toHaveBeenCalled();
		publicar();
		await waitFor(() => expect(publicarProductoMock).toHaveBeenCalledTimes(1));
		expect(subirMock).toHaveBeenCalledTimes(3);
	});

	it("uploads again when the database says the photo expired", async () => {
		publicarProductoMock.mockResolvedValue(fallo("Volvé a subir la foto.", "FOTO_INVALIDA"));
		render(<PublicarForm usuarioId="u1" />);
		await elegir(1);
		publicar();
		expect((await screen.findByRole("alert")).textContent).toBe("Volvé a subir la foto.");
		publicar();
		await waitFor(() => expect(subirMock).toHaveBeenCalledTimes(2));
	});

	it("survives a lost connection while publishing", async () => {
		publicarProductoMock.mockRejectedValue(new Error("red"));
		render(<PublicarForm usuarioId="u1" />);
		await elegir(1);
		publicar();
		await screen.findByText("No pudimos publicar el producto. Intentá de nuevo.");
		expect(screen.getAllByRole("img")).toHaveLength(1);
	});

	it("locks the button while uploading", async () => {
		subirMock.mockReturnValue(new Promise(() => {}));
		render(<PublicarForm usuarioId="u1" />);
		await elegir(1);
		publicar();
		const boton = await screen.findByRole<HTMLButtonElement>("button", { name: "Subiendo la foto…" });
		expect(boton.disabled).toBe(true);
	});

	it("sends the draft's photos without uploading them, and lets them be removed", async () => {
		publicarBorradorMock.mockResolvedValue(fallo("x"));
		const fotos = ["https://picsum.photos/a.jpg", "https://picsum.photos/b.jpg"];
		render(<PublicarForm usuarioId="u1" borrador={{ ...borrador, fotos }} />);
		fireEvent.click(screen.getByRole("button", { name: "Quitar foto del producto 1" }));
		publicar();
		await waitFor(() => expect(publicarBorradorMock).toHaveBeenCalled());
		const datos = publicarBorradorMock.mock.calls[0]![1] as FormData;
		expect(datos.getAll("fotos")).toEqual([fotos[1]]);
		expect(datos.get("productoId")).toBe("p1");
		expect(subirMock).not.toHaveBeenCalled();
	});
});
