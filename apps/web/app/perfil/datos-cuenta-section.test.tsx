import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { actualizarMock } = vi.hoisted(() => ({ actualizarMock: vi.fn() }));

vi.mock("@/lib/auth/actions/actualizar-datos-cuenta", () => ({
	actualizarDatosCuenta: actualizarMock,
}));

import { DatosCuentaSection } from "./datos-cuenta-section";

const DATOS = {
	nombre: "Diego",
	apellido: "Suárez",
	email: "diego@example.com",
	ciudad: "La Paz",
	zona: "Sopocachi",
	mostrarTelefono: false,
};

async function guardar() {
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
	});
}

afterEach(() => {
	cleanup();
	actualizarMock.mockReset();
});

describe("DatosCuentaSection", () => {
	it("does not show the previous attempt's errors after cancel and reopen", async () => {
		actualizarMock.mockResolvedValue({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: { email: ["Ese email ya está en uso."] },
		});
		render(<DatosCuentaSection datos={DATOS} />);

		fireEvent.click(screen.getByRole("button", { name: "Editar" }));
		await guardar();
		expect(screen.getByText("Ese email ya está en uso.")).toBeTruthy();
		expect(screen.getByRole("alert").textContent).toContain("Revisá los datos marcados.");

		fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
		fireEvent.click(screen.getByRole("button", { name: "Editar" }));

		expect(screen.queryByText("Ese email ya está en uso.")).toBeNull();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("shows the success message once and not again after reopening and cancelling", async () => {
		actualizarMock.mockResolvedValue({
			status: "success",
			message: "Tus datos quedaron guardados.",
			fieldErrors: {},
		});
		render(<DatosCuentaSection datos={DATOS} />);

		fireEvent.click(screen.getByRole("button", { name: "Editar" }));
		await guardar();
		expect(screen.getByRole("status").textContent).toContain("Tus datos quedaron guardados.");

		fireEvent.click(screen.getByRole("button", { name: "Editar" }));
		fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

		expect(screen.queryByRole("status")).toBeNull();
	});

	it("still shows errors from the current attempt", async () => {
		actualizarMock.mockResolvedValue({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: { ciudad: ["Elegí una ciudad de la lista."] },
		});
		render(<DatosCuentaSection datos={DATOS} />);

		fireEvent.click(screen.getByRole("button", { name: "Editar" }));
		await guardar();

		expect(screen.getByText("Elegí una ciudad de la lista.")).toBeTruthy();
	});
});
