import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ createBrowserSupabaseClient: () => null }));
vi.mock("@/lib/subastas/actions", () => ({ pujarEnSubasta: vi.fn() }));

import { getMockSubastaDetalle, MOCK_SUBASTAS } from "@/lib/mocks/data";
import type { SubastaDetalle } from "@/lib/subastas/types";
import { SubastaDetailView } from "./subasta-detail-view";

function detalle(tiendaSlug: string | null): SubastaDetalle {
	const base = getMockSubastaDetalle(MOCK_SUBASTAS[0]?.id ?? "");
	if (!base) throw new Error("mock subasta not found");
	return { ...base, vendedor: { id: "vend-1", nombreCompleto: "Carla Rojas", tiendaSlug } };
}

afterEach(() => {
	cleanup();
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
