import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/auth/actions/complete-profile", () => ({ completeProfile: vi.fn() }));
vi.mock("@/lib/auth/actions/check-store-slug", () => ({ checkStoreSlugAvailability: vi.fn() }));
vi.mock("@/lib/auth/actions/check-nombre-usuario", () => ({
	checkNombreUsuarioDisponible: vi.fn(),
}));

import { completeProfile } from "@/lib/auth/actions/complete-profile";
import { enviarDosVeces, escribir } from "../probar-envio.test-util";
import { CompleteProfileForm } from "./complete-profile-form";

afterEach(() => {
	cleanup();
});

describe("CompleteProfileForm", () => {
	it("asks for every account field next to the username, without seller toggle or store slug", () => {
		const { container } = render(
			<CompleteProfileForm phone="71111111" redirect="/publicar" nombreUsuarioRegistro="carla_c" />,
		);

		expect((screen.getByLabelText("Nombre") as HTMLInputElement).name).toBe("nombre");
		expect((screen.getByLabelText("Apellido") as HTMLInputElement).name).toBe("apellido");
		expect((screen.getByLabelText("Email") as HTMLInputElement).name).toBe("email");
		expect((screen.getByLabelText("Zona (opcional)") as HTMLInputElement).name).toBe("zona");
		expect(container.querySelector('input[name="fullName"]')).toBeNull();
		expect(screen.getByText("@carla_c")).toBeTruthy();
		expect(screen.queryByRole("switch")).toBeNull();
		expect(container.querySelector('input[name="isSeller"]')).toBeNull();
		expect(container.querySelector('input[name="storeSlug"]')).toBeNull();
		expect(screen.getByRole("button", { name: "Crear mi cuenta" })).toBeTruthy();
		expect(container.querySelector<HTMLInputElement>('input[name="phone"]')?.value).toBe("71111111");
		expect(container.querySelector<HTMLInputElement>('input[name="redirect"]')?.value).toBe("/publicar");
	});

	it("starts the city select empty with Santa Cruz de la Sierra as the first city", () => {
		render(<CompleteProfileForm phone="71111111" />);

		const ciudad = screen.getByLabelText("Ciudad (opcional)") as HTMLSelectElement;

		expect(ciudad.value).toBe("");
		expect(ciudad.options[0]?.text).toBe("Elegí tu ciudad");
		expect(ciudad.options[1]?.value).toBe("Santa Cruz de la Sierra");
	});

	it("leaves 'Mostrar mi celular en mi perfil y tienda' unchecked", () => {
		render(<CompleteProfileForm phone="71111111" />);

		expect(
			(screen.getByLabelText("Mostrar mi celular en mi perfil y tienda") as HTMLInputElement).checked,
		).toBe(false);
	});
});

describe("CompleteProfileForm: envío", () => {
	it("sends the account once, shows the failure and keeps what was typed", async () => {
		render(<CompleteProfileForm phone="71111111" redirect="/publicar" nombreUsuarioRegistro="carla_c" />);
		escribir("Nombre", "Carla");
		escribir("Apellido", "Rojas");
		escribir("Email", "carla@example.com");
		escribir("Ciudad (opcional)", "Santa Cruz de la Sierra");
		escribir("Zona (opcional)", "Equipetrol");
		fireEvent.click(screen.getByLabelText("Mostrar mi celular en mi perfil y tienda"));

		const mandado = await enviarDosVeces(vi.mocked(completeProfile), "Crear mi cuenta", "Creando tu cuenta...", {
			status: "error", message: "No pudimos guardar.", fieldErrors: {}, redirectTo: null,
		});

		expect(mandado).toEqual([
			["phone", "71111111"],
			["redirect", "/publicar"],
			["nombre", "Carla"],
			["apellido", "Rojas"],
			["email", "carla@example.com"],
			["ciudad", "Santa Cruz de la Sierra"],
			["zona", "Equipetrol"],
			["mostrarTelefono", "on"],
		]);
		expect(screen.getByText("No pudimos guardar.")).toBeTruthy();
		expect(screen.getByLabelText("Nombre")).toHaveValue("Carla");
	});
});
