import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Categoria } from "@/lib/subastas/types";

const navegacion = vi.hoisted(() => ({
	push: vi.fn(),
	busqueda: "calificacion=4",
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: navegacion.push, replace: vi.fn() }),
	usePathname: () => "/subastas",
	useSearchParams: () => new URLSearchParams(navegacion.busqueda),
}));

import { SubastasSidebar } from "./subastas-sidebar";

const CATEGORIAS: Categoria[] = [
	{ id: "electronica", nombre: "Electrónica", icono: "📱", orden: 1 },
	{ id: "hogar", nombre: "Hogar y muebles", icono: "🛋️", orden: 3 },
];

function paramsDelUltimoPush(): URLSearchParams {
	const destino = navegacion.push.mock.calls.at(-1)?.[0];
	expect(typeof destino).toBe("string");
	const url = new URL(String(destino), "https://remata.test");
	expect(url.pathname).toBe("/subastas");
	return url.searchParams;
}

beforeEach(() => {
	navegacion.push.mockReset();
	navegacion.busqueda = "calificacion=4";
});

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

describe("SubastasSidebar subcategorías", () => {
	it("sin categoría elegida no lista subcategorías", () => {
		navegacion.busqueda = "q=iphone";
		render(<SubastasSidebar categorias={CATEGORIAS} />);
		expect(screen.queryByRole("group", { name: /subcategorías/i })).toBeNull();
		expect(screen.queryByRole("button", { name: "Celulares" })).toBeNull();
	});

	it("con categoria=electronica lista sus subcategorías del catálogo y Celulares fija subcategoria manteniendo q", () => {
		navegacion.busqueda = "q=iphone&categoria=electronica&precio=0-50";
		render(<SubastasSidebar categorias={CATEGORIAS} />);

		const grupo = screen.getByRole("group", { name: "Subcategorías de Electrónica" });
		const botones = within(grupo).getAllByRole("button");
		expect(botones.map((b) => b.textContent?.trim())).toEqual([
			"Celulares",
			"Accesorios para celulares",
			"Computadoras y laptops",
			"Tablets",
			"Consolas y videojuegos",
			"Audio",
			"TV y video",
			"Cámaras y drones",
			"Relojes inteligentes",
			"Otros",
		]);
		for (const boton of botones) {
			expect(boton.getAttribute("aria-pressed")).toBe("false");
		}

		fireEvent.click(within(grupo).getByRole("button", { name: "Celulares" }));
		const params = paramsDelUltimoPush();
		expect(params.get("subcategoria")).toBe("electronica-celulares");
		expect(params.get("categoria")).toBe("electronica");
		expect(params.get("q")).toBe("iphone");
		expect(params.get("precio")).toBe("0-50");
	});

	it("marca la subcategoría activa con aria-pressed y al tocarla de nuevo la quita", () => {
		navegacion.busqueda = "q=iphone&categoria=electronica&subcategoria=electronica-celulares";
		render(<SubastasSidebar categorias={CATEGORIAS} />);

		const grupo = screen.getByRole("group", { name: "Subcategorías de Electrónica" });
		const activa = within(grupo).getByRole("button", { name: "Celulares" });
		expect(activa.getAttribute("aria-pressed")).toBe("true");
		expect(within(grupo).getByRole("button", { name: "Tablets" }).getAttribute("aria-pressed")).toBe("false");
		expect(screen.getByRole("button", { name: /Electrónica/ }).getAttribute("aria-pressed")).toBe("true");

		fireEvent.click(activa);
		const params = paramsDelUltimoPush();
		expect(params.has("subcategoria")).toBe(false);
		expect(params.get("categoria")).toBe("electronica");
		expect(params.get("q")).toBe("iphone");
	});

	it("una subcategoría que no es de la categoría no se marca como activa", () => {
		navegacion.busqueda = "categoria=electronica&subcategoria=hogar-muebles";
		render(<SubastasSidebar categorias={CATEGORIAS} />);
		const grupo = screen.getByRole("group", { name: "Subcategorías de Electrónica" });
		for (const boton of within(grupo).getAllByRole("button")) {
			expect(boton.getAttribute("aria-pressed")).toBe("false");
		}
	});

	it("cambiar de categoría o elegir Todas quita subcategoria y mantiene q", () => {
		navegacion.busqueda = "q=iphone&categoria=electronica&subcategoria=electronica-celulares";
		render(<SubastasSidebar categorias={CATEGORIAS} />);

		fireEvent.click(screen.getByRole("button", { name: /Hogar y muebles/ }));
		let params = paramsDelUltimoPush();
		expect(params.get("categoria")).toBe("hogar");
		expect(params.has("subcategoria")).toBe(false);
		expect(params.get("q")).toBe("iphone");

		fireEvent.click(screen.getByRole("button", { name: /Todas/ }));
		params = paramsDelUltimoPush();
		expect(params.has("categoria")).toBe(false);
		expect(params.has("subcategoria")).toBe(false);
		expect(params.get("q")).toBe("iphone");
	});

	it("Limpiar aparece solo con subcategoria y la quita conservando q", () => {
		navegacion.busqueda = "q=iphone&subcategoria=electronica-celulares";
		render(<SubastasSidebar categorias={CATEGORIAS} />);

		fireEvent.click(screen.getByRole("button", { name: /Limpiar/ }));
		const params = paramsDelUltimoPush();
		expect([...params.keys()]).toEqual(["q"]);
		expect(params.get("q")).toBe("iphone");
	});

	it("sin filtros (solo q) no muestra Limpiar", () => {
		navegacion.busqueda = "q=iphone";
		render(<SubastasSidebar categorias={CATEGORIAS} />);
		expect(screen.queryByRole("button", { name: /Limpiar/ })).toBeNull();
	});
});
