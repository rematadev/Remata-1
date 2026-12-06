import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { pujarMock } = vi.hoisted(() => ({ pujarMock: vi.fn() }));

vi.mock("@/lib/subastas/actions", () => ({
	pujarEnSubasta: pujarMock,
}));

import { formatPrecio } from "@/lib/subastas/format";
import { PujaForm } from "./puja-form";

function inputMonto(container: HTMLElement): HTMLInputElement {
	const monto = container.querySelector<HTMLInputElement>('input[name="monto"]');
	if (!monto) throw new Error("monto input not found");
	return monto;
}

describe("PujaForm", () => {
	it("steps the bid amount by Bs 10 starting at precio actual + incremento", () => {
		const { container } = render(
			<PujaForm subastaId="s1" precioActual={4200} incrementoMinimo={50} />,
		);
		const monto = inputMonto(container);

		expect(monto.getAttribute("step")).toBe("10");
		expect(monto.getAttribute("min")).toBe("4250");
		expect(monto.value).toBe("4250");
	});

	it("disables browser validation so messages are shown in Spanish", () => {
		const { container } = render(
			<PujaForm subastaId="s1" precioActual={4200} incrementoMinimo={50} />,
		);

		expect(container.querySelector("form")?.noValidate).toBe(true);
	});

	it("blocks a bid under the minimum with a Spanish message and does not submit", () => {
		pujarMock.mockReset();
		const { container } = render(
			<PujaForm subastaId="s1" precioActual={4200} incrementoMinimo={50} />,
		);
		const monto = inputMonto(container);

		fireEvent.change(monto, { target: { value: "4000" } });
		fireEvent.submit(monto.form as HTMLFormElement);

		expect(screen.getByText(`Tu puja tiene que ser de al menos ${formatPrecio(4250)}.`)).toBeTruthy();
		expect(pujarMock).not.toHaveBeenCalled();
	});

	it("raises the amount to the new minimum when the live price goes above it", () => {
		const { container, rerender } = render(
			<PujaForm subastaId="s1" precioActual={4200} incrementoMinimo={50} />,
		);

		rerender(<PujaForm subastaId="s1" precioActual={4500} incrementoMinimo={50} />);

		const monto = inputMonto(container);
		expect(monto.value).toBe("4550");
		expect(monto.getAttribute("min")).toBe("4550");
	});

	it("keeps a higher amount the user typed when the price rises below it", () => {
		const { container, rerender } = render(
			<PujaForm subastaId="s1" precioActual={4200} incrementoMinimo={50} />,
		);
		fireEvent.change(inputMonto(container), { target: { value: "5000" } });

		rerender(<PujaForm subastaId="s1" precioActual={4300} incrementoMinimo={50} />);

		expect(inputMonto(container).value).toBe("5000");
	});
});
