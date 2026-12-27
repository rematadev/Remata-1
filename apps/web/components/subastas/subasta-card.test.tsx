import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MOCK_SUBASTAS } from "@/lib/mocks/data";
import type { SubastaFeedItem } from "@/lib/subastas/types";
import { SubastaCard } from "./subasta-card";

const BASE = MOCK_SUBASTAS[0] as SubastaFeedItem;

function conVendedor(tiendaSlug: string | null): SubastaFeedItem {
	return { ...BASE, vendedor: { id: "vend-1", nombreCompleto: "Carla Rojas", tiendaSlug } };
}

afterEach(() => {
	cleanup();
});

describe("SubastaCard seller", () => {
	it("shows the seller's name and no @ when the seller has no store", () => {
		const { container } = render(<SubastaCard subasta={conVendedor(null)} />);

		expect(screen.getByText("Carla Rojas")).toBeTruthy();
		expect(container.textContent).not.toContain("@");
		expect(container.querySelector('a[href^="/tiendas/"]')).toBeNull();
	});

	it("shows the @slug when the seller has a store", () => {
		render(<SubastaCard subasta={conVendedor("carla-shop")} />);

		expect(screen.getByText("@carla-shop")).toBeTruthy();
	});
});

describe("SubastaCard envío gratis", () => {
	it.each(["programada", "activa"] as const)("lo muestra en una subasta %s", (estado) => {
		render(<SubastaCard subasta={{ ...BASE, estado, envioGratis: true }} />);
		expect(screen.getByText("Envío gratis")).toBeTruthy();
	});

	it("no lo muestra si quien vende no lo ofrece", () => {
		render(<SubastaCard subasta={{ ...BASE, estado: "activa" }} />);
		expect(screen.queryByText("Envío gratis")).toBeNull();
	});

	it.each(["finalizada", "cancelada"] as const)("no lo muestra en una subasta %s", (estado) => {
		render(<SubastaCard subasta={{ ...BASE, estado, envioGratis: true }} />);
		expect(screen.queryByText("Envío gratis")).toBeNull();
	});
});
