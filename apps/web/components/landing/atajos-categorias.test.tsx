import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { esCategoriaId, esSubcategoriaDe } from "@/lib/categorias/catalogo";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { CategoriasLanding } from "./categorias-landing";
import { Hero } from "./hero";

afterEach(cleanup);

function hrefsDeCategoria(container: HTMLElement): URL[] {
	return [...container.querySelectorAll("a[href]")]
		.map((a) => new URL(a.getAttribute("href") ?? "", "https://remata.test"))
		.filter((url) => url.pathname === "/subastas" && url.searchParams.size > 0);
}

function expectAtajosValidos(urls: URL[]) {
	expect(urls.length).toBeGreaterThan(0);
	for (const url of urls) {
		const categoria = url.searchParams.get("categoria") ?? "";
		const subcategoria = url.searchParams.get("subcategoria");
		expect([...url.searchParams.keys()].every((k) => k === "categoria" || k === "subcategoria")).toBe(true);
		expect(esCategoriaId(categoria), `categoría inválida en ${url.search}`).toBe(true);
		if (subcategoria !== null) {
			expect(esSubcategoriaDe(categoria, subcategoria), `subcategoría inválida en ${url.search}`).toBe(true);
		}
	}
}

describe("atajos de categorías en la landing", () => {
	it("cada atajo de CategoriasLanding apunta a una categoría o par categoría/subcategoría real", () => {
		const { container } = render(<CategoriasLanding />);
		const urls = hrefsDeCategoria(container);
		expect(urls).toHaveLength(8);
		expectAtajosValidos(urls);
	});

	it("cada atajo del Hero apunta a una categoría o par categoría/subcategoría real", () => {
		const { container } = render(<Hero />);
		const urls = hrefsDeCategoria(container);
		expect(urls).toHaveLength(5);
		expectAtajosValidos(urls);
	});

	it("Gaming lleva a Consolas y videojuegos dentro de Electrónica", () => {
		const { getAllByRole } = render(
			<>
				<CategoriasLanding />
				<Hero />
			</>,
		);
		const gaming = getAllByRole("link", { name: /Gaming/ });
		expect(gaming).toHaveLength(2);
		for (const link of gaming) {
			expect(link.getAttribute("href")).toBe("/subastas?categoria=electronica&subcategoria=electronica-consolas");
		}
	});
});
