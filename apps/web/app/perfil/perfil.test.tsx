import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrentUserLookup, UserProfile } from "@/lib/types/auth";

const { getCurrentUserMock, redirectMock, pagosMock, cobrosMock } = vi.hoisted(() => ({
	pagosMock: vi.fn(async () => false),
	cobrosMock: vi.fn(async () => false),
	getCurrentUserMock: vi.fn(),
	redirectMock: vi.fn((destino: string) => {
		throw new Error(`NEXT_REDIRECT ${destino}`);
	}),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
	redirect: redirectMock,
}));
vi.mock("@/lib/auth/queries/get-current-user", () => ({ getCurrentUser: getCurrentUserMock }));
vi.mock("@/lib/auth/actions/actualizar-datos-cuenta", () => ({ actualizarDatosCuenta: vi.fn() }));
vi.mock("@/lib/auth/actions/sign-out", () => ({ signOut: vi.fn() }));

vi.mock("@/lib/cobros/servidor", () => ({ pagosActivos: pagosMock, tieneCobros: cobrosMock }));
vi.mock("@/components/cobros/seccion-perfil", () => ({
	SeccionQrPerfil: ({ usuarioId }: { usuarioId: string }) => <section aria-label="Tu QR para cobrar">{usuarioId}</section>,
}));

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

	it("links from Cuenta to SMS password recovery without a store or payments", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());

		render(await PerfilPage());

		const cuenta = screen.getByRole("region", { name: "Cuenta" });
		const enlace = within(cuenta).getByRole("link", { name: /Cambiar contraseña/ });
		expect(enlace.getAttribute("href")).toBe("/auth/recuperar");
	});

	it("leads to Mis envíos", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());

		render(await PerfilPage());

		expect(screen.getByRole("link", { name: /Mis entregas/ }).getAttribute("href")).toBe("/perfil/envios");
	});

	it("sends a visitor without a session to /auth", async () => {
		getCurrentUserMock.mockResolvedValue({ status: "anonymous", user: null, message: null });

		await expect(PerfilPage()).rejects.toThrow("NEXT_REDIRECT /auth?redirect=/perfil");
	});
});

describe("/perfil — Tu QR para cobrar", () => {
	it("con los pagos apagados el perfil queda como antes", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());

		const { container } = render(await PerfilPage());

		expect(screen.queryByRole("region", { name: "Tu QR para cobrar" })).toBeNull();
		expect(container.textContent).not.toContain("QR");
		expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Mis datos", "Cuenta", "Actividad"]);
	});

	it("con los pagos prendidos suma la sección del QR", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());
		pagosMock.mockResolvedValueOnce(true);

		render(await PerfilPage());

		expect(screen.getByRole("region", { name: "Tu QR para cobrar" }).textContent).toBe("user-1");
	});

	it("con los pagos apagados y cobros hechos deja entrar a verlos", async () => {
		getCurrentUserMock.mockResolvedValue(sesion());
		cobrosMock.mockResolvedValueOnce(true);

		render(await PerfilPage());

		expect(screen.getByRole("link", { name: "Ver mis cobros" }).getAttribute("href")).toBe("/perfil/cobros");
		expect(screen.queryByRole("region", { name: "Tu QR para cobrar" })).toBeNull();
	});
});
