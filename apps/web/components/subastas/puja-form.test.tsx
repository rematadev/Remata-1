import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/subastas/actions", () => ({
	pujarEnSubasta: vi.fn(),
}));

import { PujaForm } from "./puja-form";

describe("PujaForm", () => {
	it("steps the bid amount by Bs 10 starting at precio actual + incremento", () => {
		const { container } = render(
			<PujaForm subastaId="s1" precioActual={4200} incrementoMinimo={50} />,
		);
		const monto = container.querySelector<HTMLInputElement>(
			'input[name="monto"]',
		);

		expect(monto).not.toBeNull();
		expect(monto?.getAttribute("step")).toBe("10");
		expect(monto?.getAttribute("min")).toBe("4250");
		expect(monto?.value).toBe("4250");
	});
});
