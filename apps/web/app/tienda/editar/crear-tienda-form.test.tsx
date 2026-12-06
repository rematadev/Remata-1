import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { crearTiendaMock, checkSlugMock } = vi.hoisted(() => ({
	crearTiendaMock: vi.fn(),
	checkSlugMock: vi.fn(),
}));

vi.mock("@/lib/tienda/crear-tienda", () => ({ crearTienda: crearTiendaMock }));
vi.mock("@/lib/auth/actions/check-store-slug", () => ({
	checkStoreSlugAvailability: checkSlugMock,
}));

import { CrearTiendaForm } from "./crear-tienda-form";

function inputSlug(): HTMLInputElement {
	return screen.getByLabelText("Nombre corto de tu tienda") as HTMLInputElement;
}

function botonCrear(): HTMLButtonElement {
	return screen.getByRole("button", { name: /Crear mi tienda/ }) as HTMLButtonElement;
}

async function escribir(valor: string) {
	fireEvent.change(inputSlug(), { target: { value: valor } });
	await act(async () => {
		await vi.advanceTimersByTimeAsync(450);
	});
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	crearTiendaMock.mockReset();
	checkSlugMock.mockReset();
});

describe("CrearTiendaForm", () => {
	it("does not leave the submit button disabled when the availability check fails", async () => {
		checkSlugMock.mockRejectedValue(new Error("network"));
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		render(<CrearTiendaForm salirHref="/subastas" />);

		await escribir("mi-tienda");

		expect(botonCrear().disabled).toBe(false);
		consoleError.mockRestore();
	});

	it("hides the previous submit's slug error once the slug is edited", async () => {
		crearTiendaMock.mockResolvedValue({
			status: "error",
			message: null,
			fieldErrors: { slug: ["Ese nombre de tienda ya está en uso."] },
		});
		checkSlugMock.mockResolvedValue({
			status: "available",
			message: "@otra-tienda está disponible.",
			normalizedSlug: "otra-tienda",
		});
		render(<CrearTiendaForm salirHref="/subastas" />);

		fireEvent.change(inputSlug(), { target: { value: "tomada" } });
		await act(async () => {
			fireEvent.submit(inputSlug().form as HTMLFormElement);
		});
		expect(screen.getByText("Ese nombre de tienda ya está en uso.")).toBeTruthy();

		await escribir("otra-tienda");

		expect(screen.queryByText("Ese nombre de tienda ya está en uso.")).toBeNull();
		expect(screen.getByText("@otra-tienda está disponible.")).toBeTruthy();
	});
});
