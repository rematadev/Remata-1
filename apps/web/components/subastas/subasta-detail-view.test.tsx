import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ createBrowserSupabaseClient: () => null }));
vi.mock("@/lib/subastas/actions", () => ({ pujarEnSubasta: vi.fn() }));

import { getMockSubastaDetalle, MOCK_SUBASTAS } from "@/lib/mocks/data";
import { CONDICION_LABELS, type SubastaDetalle } from "@/lib/subastas/types";
import { formatPrecio } from "@/lib/subastas/format";
import { SubastaDetailView } from "./subasta-detail-view";

function detalle(tiendaSlug: string | null): SubastaDetalle {
	const base = getMockSubastaDetalle(MOCK_SUBASTAS[0]?.id ?? "");
	if (!base) throw new Error("mock subasta not found");
	return { ...base, estado: "activa", finalizaEn: "2099-01-01T12:00:00Z", vendedor: { id: "vend-1", nombreCompleto: "Carla Rojas", tiendaSlug } };
}

afterEach(() => {
	cleanup();
});

describe("SubastaDetailView presentation", () => {
	it.each([
		["con fotos, van primero", ["https://picsum.photos/id/10/600/600"]],
		["sin fotos, el aviso queda después de la subasta", []],
	])("exposes readable live auction data and the page order: %s", (_caso, fotos) => {
		const base = detalle(null);
		const subasta = { ...base, producto: { ...base.producto, fotos } };
		render(<SubastaDetailView subasta={subasta} pujasIniciales={[]} userId={null} />);
		const title = screen.getByRole("heading", { level: 1, name: subasta.producto.titulo });
		const auction = screen.getByRole("region", { name: "La subasta" });
		const gallery = screen.getByRole("region", { name: "Fotos del producto" });
		const details = screen.getByRole("region", { name: "Detalles del producto" });
		const seller = screen.getByRole("region", { name: "Vendedor" });
		const history = screen.getByRole("region", { name: "Actividad de pujas" });
		const ordered = fotos.length
			? [gallery, title, auction, details, seller, history]
			: [title, auction, gallery, details, seller, history];
		for (let i = 1; i < ordered.length; i++) {
			expect(ordered[i - 1]!.compareDocumentPosition(ordered[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		}
		expect(screen.getByText(CONDICION_LABELS[subasta.producto.condicion])).toBeTruthy();
		expect(within(auction).getByText("Precio actual")).toBeTruthy();
		expect(within(auction).getByText(formatPrecio(subasta.precioActual))).toBeTruthy();
		expect(within(auction).getByText(`${subasta.totalPujas} pujas`)).toBeTruthy();
		expect(within(auction).getByText(`Precio base: ${formatPrecio(subasta.producto.precioBase)}`)).toBeTruthy();
		expect(within(auction).getByText(`Incremento mínimo: ${formatPrecio(subasta.incrementoMinimo)}`)).toBeTruthy();
		expect(within(auction).getByText("Tiempo restante")).toBeTruthy();
		expect(within(auction).queryByText("Terminó")).toBeNull();
		expect(within(details).getByText(subasta.producto.descripcion)).toBeTruthy();
	});

	it("preserves the guest login destination and renders no bid form", () => {
		const subasta = detalle(null);
		const { container } = render(<SubastaDetailView subasta={subasta} pujasIniciales={[]} userId={null} />);
		expect(screen.getByRole("link", { name: "Ingresá para pujar" }).getAttribute("href")).toBe(`/auth?redirect=/subastas/${subasta.id}`);
		expect(container.querySelector("form")).toBeNull();
	});

	it("preserves the owner restriction without login or bid controls", () => {
		const { container } = render(<SubastaDetailView subasta={detalle(null)} pujasIniciales={[]} userId="vend-1" />);
		expect(screen.getByText("No podés pujar en tu propia subasta.")).toBeTruthy();
		expect(container.querySelector("form")).toBeNull();
		expect(screen.queryByRole("link", { name: "Ingresá para pujar" })).toBeNull();
	});

	it("renders exactly one real bidder form with the existing minimum and history", () => {
		const subasta = detalle(null);
		const monto = subasta.precioActual + subasta.incrementoMinimo;
		const { container } = render(<SubastaDetailView subasta={subasta} userId="buyer-1" pujasIniciales={[{
			id: "bid-1", compradorId: "buyer-1", compradorNombre: "Ana", monto: subasta.precioActual, creadaEn: "2026-01-01T12:00:00Z",
		}]} />);
		expect(container.querySelectorAll("form")).toHaveLength(1);
		expect(screen.getByRole("spinbutton").getAttribute("min")).toBe(String(monto));
		expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe(String(monto));
		expect(screen.getByRole("button", { name: `Pujar ${formatPrecio(monto)}` })).toBeTruthy();
		expect(screen.getByText("Vos")).toBeTruthy();
		expect(screen.queryByRole("link", { name: "Ingresá para pujar" })).toBeNull();
	});

	it.each([null, "vend-1", "buyer-1"])("preserves ended behavior for %s", (userId) => {
		const { container } = render(<SubastaDetailView subasta={{ ...detalle(null), estado: "finalizada", finalizaEn: "2000-01-01T12:00:00Z" }} pujasIniciales={[]} userId={userId} />);
		expect(screen.getByText("Esta subasta terminó")).toBeTruthy();
		expect(screen.getByText("Terminó")).toBeTruthy();
		expect(container.querySelector("form")).toBeNull();
		expect(screen.queryByRole("link", { name: "Ingresá para pujar" })).toBeNull();
		expect(screen.queryByText("No podés pujar en tu propia subasta.")).toBeNull();
	});
});

describe("SubastaDetailView seller", () => {
	it("shows the seller's name without a store link when there is no store", () => {
		const { container } = render(
			<SubastaDetailView subasta={detalle(null)} pujasIniciales={[]} userId={null} />,
		);

		expect(screen.getByText("Carla Rojas")).toBeTruthy();
		expect(container.querySelector('a[href^="/tiendas/"]')).toBeNull();
		expect(screen.queryByText(/Ver tienda/)).toBeNull();
		expect(screen.queryByText(/^@/)).toBeNull();
	});

	it("links to the store when the seller has one", () => {
		const { container } = render(
			<SubastaDetailView subasta={detalle("carla-shop")} pujasIniciales={[]} userId={null} />,
		);

		expect(container.querySelector('a[href="/tiendas/carla-shop"]')).not.toBeNull();
		expect(screen.getByText("@carla-shop")).toBeTruthy();
		expect(screen.getByText(/Ver tienda/)).toBeTruthy();
	});
});

describe("SubastaDetailView entregas", () => {
	const ver = (cambios: Partial<SubastaDetalle>) =>
		render(<SubastaDetailView subasta={{ ...detalle(null), ...cambios }} pujasIniciales={[]} userId={null} />);
	const entregas = [{ dia: 6, desde: 10, hasta: 12, lugar: 'Plaza 24 de Septiembre' }, { dia: 1, desde: 9, hasta: 11, lugar: 'Mercado Los Pozos' }];

	it("lista cada punto antes de comprar", () => {
		ver({ entregas });
		const seccion = screen.getByRole("region", { name: "Entregas" });
		expect(seccion.textContent).toContain("Sábado, de 10:00 a 12:00");
		expect(seccion.textContent).toContain("Mercado Los Pozos");
		expect(seccion.textContent).toContain("¿No querés esperar? Después de pagar coordinan un Yango o que pases a recogerlo.");
	});

	it("sin puntos dice que coordinan por WhatsApp", () => {
		ver({ entregas: [] });
		expect(screen.getByRole("region", { name: "Entregas" }).textContent).toContain("Coordinan la entrega por WhatsApp");
	});

	it("si no se pudo leer no muestra la sección", () => {
		ver({});
		expect(screen.queryByRole("region", { name: "Entregas" })).toBeNull();
	});

	it.each(["finalizada", "cancelada"] as const)("no la muestra en una subasta %s", (estado) => {
		ver({ estado, entregas });
		expect(screen.queryByRole("region", { name: "Entregas" })).toBeNull();
	});
});

describe("SubastaDetailView photos", () => {
	const ver = (fotos: string[]) => {
		const base = detalle(null);
		return render(<SubastaDetailView subasta={{ ...base, producto: { ...base.producto, fotos } }} pujasIniciales={[]} userId={null} />);
	};
	const region = () => screen.getByRole("region", { name: "Fotos del producto" });
	const url = (n: number) => `https://picsum.photos/seed/${n}/400/300`;

	it.each([0, 1])("with %i photos looks like before: no controls", (n) => {
		ver(Array.from({ length: n }, (_, i) => url(i)));
		expect(within(region()).queryByRole("button")).toBeNull();
		expect(within(region()).queryAllByRole("img")).toHaveLength(n);
		if (!n) expect(within(region()).getByText("Sin foto")).toBeTruthy();
	});

	it("shows every photo, a counter, thumbnail buttons and arrow keys", () => {
		ver([url(1), url(2), url(3)]);
		const galeria = within(region());
		expect(galeria.getAllByRole("img", { name: /^Florero|foto \d de 3$/ }).length).toBe(3);
		expect(galeria.getByText("1 de 3")).toBeTruthy();
		const miniatura = galeria.getByRole("button", { name: "Ver foto 3 de 3" });
		fireEvent.click(miniatura);
		expect(galeria.getByText("3 de 3")).toBeTruthy();
		expect(miniatura.getAttribute("aria-current")).toBe("true");
		const pista = galeria.getByRole("list", { name: "Fotos, usá las flechas para cambiar" });
		expect(pista.getAttribute("tabindex")).toBe("0");
		fireEvent.keyDown(pista, { key: "ArrowLeft" });
		expect(galeria.getByText("2 de 3")).toBeTruthy();
		fireEvent.keyDown(pista, { key: "ArrowRight" });
		fireEvent.keyDown(pista, { key: "ArrowRight" });
		expect(galeria.getByText("3 de 3")).toBeTruthy();
	});

	it("follows a swipe", () => {
		ver([url(1), url(2)]);
		const pista = within(region()).getByRole("list", { name: /Fotos/ });
		Object.defineProperty(pista, "clientWidth", { value: 300 });
		pista.scrollLeft = 300;
		fireEvent.scroll(pista);
		expect(within(region()).getByText("2 de 2")).toBeTruthy();
	});
});

describe("corrección de Remata", () => {
	it("muestra cuándo se corrigió y el aviso de quien pujó", () => {
		const aviso = "Remata corrigió el título. Tu puja sigue en pie.";
		render(<SubastaDetailView subasta={detalle(null)} pujasIniciales={[]} userId={null} correccion={{ corregida: "el 2 de enero", aviso }} />);
		expect(screen.getByText("Corregida por Remata el 2 de enero")).toBeTruthy();
		expect(screen.getByText(aviso)).toBeTruthy();
	});

	it("sin corrección no dice nada", () => {
		render(<SubastaDetailView subasta={detalle(null)} pujasIniciales={[]} userId={null} />);
		expect(screen.queryByText(/Corregida por Remata/)).toBeNull();
	});
});
