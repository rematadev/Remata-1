import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrentUserLookup, UserProfile } from "@/lib/types/auth";

const { getCurrentUserMock, redirectMock } = vi.hoisted(() => ({
	getCurrentUserMock: vi.fn(),
	redirectMock: vi.fn((destino: string) => {
		throw new Error(`NEXT_REDIRECT ${destino}`);
	}),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
	redirect: redirectMock,
}));
vi.mock("@/lib/auth/queries/get-current-user", () => ({ getCurrentUser: getCurrentUserMock }));
vi.mock("@/lib/auth/actions/actualizar-datos-cuenta", () => ({ actualizarDatosCuenta: vi.fn() }));
vi.mock("@/lib/auth/actions/sign-out", () => ({ signOut: vi.fn() }));

import PerfilPage from "./page";

const PERFIL: UserProfile = {
	id: "user-1",
	phone: "+59171234567",
	fullName: "Diego Suárez",
	nombre: "Diego",
	apellido: "Suárez",
	email: "diego@example.com",
	ciudad: "La Paz",
	zona: "Sopocachi",
	mostrarTelefono: true,
	isSeller: false,
	storeSlug: null,
};

function sesion(perfil: Partial<UserProfile> = {}): CurrentUserLookup {
	return {
		status: "authenticated",
		message: null,
		user: { id: "user-1", phone: "71234567", profile: { ...PERFIL, ...perfil } },
	};
}

afterEach(() => {
	cleanup();
	getCurrentUserMock.mockReset();
});

describe("/perfil — Mis datos", () => {
	it("shows the account data and the phone visibility choice", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());

		render(await PerfilPage());

		const seccion = screen.getByRole("region", { name: "Mis datos" });
		const datos = within(seccion);
		expect(datos.getByText("Nombre").nextElementSibling?.textContent).toBe("Diego");
		expect(datos.getByText("Apellido").nextElementSibling?.textContent).toBe("Suárez");
		expect(datos.getByText("Email").nextElementSibling?.textContent).toBe("diego@example.com");
		expect(datos.getByText("Ciudad").nextElementSibling?.textContent).toBe("La Paz");
		expect(datos.getByText("Zona").nextElementSibling?.textContent).toBe("Sopocachi");
		expect(datos.getByText("Celular público").nextElementSibling?.textContent).toBe(
			"Visible en tu perfil y tienda",
		);
		expect(datos.queryByLabelText("Nombre")).toBeNull();
	});

	it("shows dashes for missing optional data and a hidden phone", async () => {
		getCurrentUserMock.mockResolvedValue(sesion({ ciudad: null, zona: null, mostrarTelefono: false }));

		render(await PerfilPage());

		const datos = within(screen.getByRole("region", { name: "Mis datos" }));
		expect(datos.getByText("Ciudad").nextElementSibling?.textContent).toBe("—");
		expect(datos.getByText("Zona").nextElementSibling?.textContent).toBe("—");
		expect(datos.getByText("Celular público").nextElementSibling?.textContent).toBe("Oculto");
	});

	it("opens the edit form prefilled with the current data", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());

		render(await PerfilPage());
		fireEvent.click(screen.getByRole("button", { name: "Editar" }));

		expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Diego");
		expect((screen.getByLabelText("Apellido") as HTMLInputElement).value).toBe("Suárez");
		expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("diego@example.com");
		expect((screen.getByLabelText("Ciudad (opcional)") as HTMLSelectElement).value).toBe("La Paz");
		expect((screen.getByLabelText("Zona (opcional)") as HTMLInputElement).value).toBe("Sopocachi");
		expect(
			(screen.getByLabelText("Mostrar mi celular en mi perfil y tienda") as HTMLInputElement).checked,
		).toBe(true);
		expect(screen.getByRole("button", { name: "Guardar" })).toBeTruthy();
		expect(document.querySelector('input[name="fullName"]')).toBeNull();
	});

	it("goes back to the summary on Cancelar", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());

		render(await PerfilPage());
		fireEvent.click(screen.getByRole("button", { name: "Editar" }));
		fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

		expect(screen.queryByLabelText("Nombre")).toBeNull();
		expect(screen.getByRole("button", { name: "Editar" })).toBeTruthy();
	});

	it("sends a visitor without a session to /auth", async () => {
		getCurrentUserMock.mockResolvedValue({ status: "anonymous", user: null, message: null });

		await expect(PerfilPage()).rejects.toThrow("NEXT_REDIRECT /auth?redirect=/perfil");
	});
});
