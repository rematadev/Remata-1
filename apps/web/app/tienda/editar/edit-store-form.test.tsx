import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { updateStoreMock, checkSlugMock } = vi.hoisted(() => ({
	updateStoreMock: vi.fn(),
	checkSlugMock: vi.fn(),
}));

vi.mock("@/lib/auth/actions/update-store", () => ({ updateStore: updateStoreMock }));
vi.mock("@/lib/auth/actions/check-store-slug", () => ({
	checkStoreSlugAvailability: checkSlugMock,
}));

import { EditStoreForm } from "./edit-store-form";

function inputSlug(): HTMLInputElement {
	return document.querySelector<HTMLInputElement>('input[name="slug"]') as HTMLInputElement;
}

function botonGuardar(): HTMLButtonElement {
	return screen.getByRole("button", { name: /Guardar cambios/ }) as HTMLButtonElement;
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
	updateStoreMock.mockReset();
	checkSlugMock.mockReset();
});

describe("EditStoreForm", () => {
	it("does not leave the save button disabled when the availability check fails", async () => {
		checkSlugMock.mockRejectedValue(new Error("network"));
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		render(<EditStoreForm currentSlug="mi-tienda" />);

		await escribir("otra-tienda");

		expect(botonGuardar().disabled).toBe(false);
		consoleError.mockRestore();
	});

	it("ignores an availability answer for a slug the user already changed", async () => {
		let responderPrimera: (valor: unknown) => void = () => undefined;
		checkSlugMock
			.mockImplementationOnce(
				() => new Promise((resolve) => {
					responderPrimera = resolve;
				}),
			)
			.mockResolvedValueOnce({
				status: "available",
				message: "@segunda está disponible.",
				normalizedSlug: "segunda",
			});
		render(<EditStoreForm currentSlug="mi-tienda" />);

		await escribir("primera");
		await escribir("segunda");
		await act(async () => {
			responderPrimera({ status: "taken", message: "@primera ya está en uso.", normalizedSlug: "primera" });
		});

		expect(screen.queryByText("@primera ya está en uso.")).toBeNull();
		expect(screen.getByText("@segunda está disponible.")).toBeTruthy();
	});

	it("hides the previous save's slug error once the slug is edited", async () => {
		updateStoreMock.mockResolvedValue({
			status: "error",
			message: null,
			fieldErrors: { slug: ["Ese slug ya está en uso."] },
		});
		checkSlugMock.mockResolvedValue({
			status: "available",
			message: "@libre está disponible.",
			normalizedSlug: "libre",
		});
		render(<EditStoreForm currentSlug="mi-tienda" />);

		await act(async () => {
			fireEvent.submit(inputSlug().form as HTMLFormElement);
		});
		expect(screen.getByText("Ese slug ya está en uso.")).toBeTruthy();

		await escribir("libre");

		expect(screen.queryByText("Ese slug ya está en uso.")).toBeNull();
	});
});
