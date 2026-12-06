import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NombreUsuarioDisponibilidadState } from "@/lib/auth/actions/check-nombre-usuario-state";

const { checkMock } = vi.hoisted(() => ({ checkMock: vi.fn() }));

vi.mock("@/lib/auth/actions/check-nombre-usuario", () => ({
	checkNombreUsuarioDisponible: checkMock,
}));

import { NombreUsuarioField } from "./nombre-usuario-field";

type Pendiente = { resolver: (estado: NombreUsuarioDisponibilidadState) => void };

let pendientes: Pendiente[] = [];

beforeEach(() => {
	vi.useFakeTimers();
	pendientes = [];
	checkMock.mockImplementation(
		() =>
			new Promise<NombreUsuarioDisponibilidadState>((resolve) => {
				pendientes.push({ resolver: resolve });
			}),
	);
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	checkMock.mockReset();
});

async function escribir(input: HTMLElement, valor: string) {
	fireEvent.change(input, { target: { value: valor } });
	await act(async () => {
		vi.advanceTimersByTime(500);
	});
}

async function responder(indice: number, estado: NombreUsuarioDisponibilidadState) {
	await act(async () => {
		pendientes[indice]?.resolver(estado);
	});
}

describe("NombreUsuarioField availability", () => {
	it("ignores an older response that arrives after a newer one", async () => {
		render(<NombreUsuarioField />);
		const input = screen.getByLabelText("Nombre de usuario");

		await escribir(input, "diego");
		await escribir(input, "diego_scz");
		expect(checkMock).toHaveBeenCalledTimes(2);

		await responder(1, { status: "available", message: "Disponible.", nombreUsuario: "diego_scz" });
		await responder(0, { status: "taken", message: "Ese usuario ya está en uso.", nombreUsuario: "diego" });

		expect(screen.getByText("✓ @diego_scz está disponible")).toBeTruthy();
		expect(screen.queryByText("Ese usuario ya está en uso.")).toBeNull();
	});

	it("ignores a response for a value the user already changed", async () => {
		render(<NombreUsuarioField />);
		const input = screen.getByLabelText("Nombre de usuario");

		await escribir(input, "diego");
		fireEvent.change(input, { target: { value: "di" } });
		await responder(0, { status: "available", message: "Disponible.", nombreUsuario: "diego" });

		expect(screen.queryByText("✓ @diego está disponible")).toBeNull();
		expect(
			screen.getByText("3 a 20 caracteres: letras minúsculas, números o guion bajo."),
		).toBeTruthy();
	});

	it("shows the response for the current value", async () => {
		render(<NombreUsuarioField />);
		const input = screen.getByLabelText("Nombre de usuario");

		await escribir(input, "Diego_Scz");
		await responder(0, { status: "taken", message: "Ese usuario ya está en uso.", nombreUsuario: "diego_scz" });

		expect(checkMock).toHaveBeenCalledWith({ nombreUsuario: "diego_scz" });
		expect(screen.getByText("Ese usuario ya está en uso.")).toBeTruthy();
	});

	it("stops showing 'Verificando' when the availability check fails", async () => {
		checkMock.mockRejectedValueOnce(new Error("network"));
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		render(<NombreUsuarioField />);

		await escribir(screen.getByLabelText("Nombre de usuario"), "diego_scz");
		await act(async () => {
			await Promise.resolve();
		});

		expect(screen.queryByText("Verificando disponibilidad...")).toBeNull();
		consoleError.mockRestore();
	});
});
