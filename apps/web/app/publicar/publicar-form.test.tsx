import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/publicar/actions", () => ({
	publicarProducto: vi.fn(),
}));

import { PublicarForm } from "./publicar-form";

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
});
