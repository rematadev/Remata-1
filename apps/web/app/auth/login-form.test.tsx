import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
	redirect: vi.fn(),
}));

vi.mock("@/lib/auth/actions/iniciar-sesion", () => ({ iniciarSesion: vi.fn() }));
vi.mock("@/lib/auth/actions/request-phone-otp", () => ({ requestPhoneOtp: vi.fn() }));

import AuthPage from "./page";
import AuthCelularPage from "./celular/page";

afterEach(() => {
	cleanup();
});

function enlace(nombre: string) {
	return screen.getByRole("link", { name: nombre }).getAttribute("href");
}

describe("/auth login", () => {
	it("renders usuario and contraseña fields instead of the phone field", async () => {
		const { container } = render(await AuthPage({ searchParams: Promise.resolve({}) }));

		const usuario = screen.getByLabelText("Usuario");
		const password = screen.getByLabelText("Contraseña");
		expect(usuario.getAttribute("name")).toBe("usuario");
		expect(usuario.getAttribute("autocomplete")).toBe("username");
		expect(password.getAttribute("name")).toBe("password");
		expect(password.getAttribute("type")).toBe("password");
		expect(password.getAttribute("autocomplete")).toBe("current-password");
		expect(container.querySelector('input[name="phone"]')).toBeNull();
		expect(screen.getByRole("button", { name: "Ingresar" })).toBeTruthy();
	});

	it("shows and hides the password", async () => {
		render(await AuthPage({ searchParams: Promise.resolve({}) }));
		const password = screen.getByLabelText("Contraseña");

		fireEvent.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
		expect(password.getAttribute("type")).toBe("text");

		fireEvent.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
		expect(password.getAttribute("type")).toBe("password");
	});

	it("links to recovery, signup and the legacy SMS login", async () => {
		render(await AuthPage({ searchParams: Promise.resolve({}) }));

		expect(enlace("¿Olvidaste tu contraseña?")).toBe("/auth/recuperar");
		expect(enlace("Creá una")).toBe("/auth/registro");
		expect(enlace("Entrar con código por SMS (cuentas anteriores)")).toBe("/auth/celular");
	});

	it("keeps the redirect target in the form and the links", async () => {
		const { container } = render(
			await AuthPage({ searchParams: Promise.resolve({ redirect: "/publicar" }) }),
		);

		expect(
			container.querySelector<HTMLInputElement>('input[name="redirect"]')?.value,
		).toBe("/publicar");
		expect(enlace("¿Olvidaste tu contraseña?")).toBe("/auth/recuperar?redirect=%2Fpublicar");
		expect(enlace("Creá una")).toBe("/auth/registro?redirect=%2Fpublicar");
		expect(enlace("Entrar con código por SMS (cuentas anteriores)")).toBe(
			"/auth/celular?redirect=%2Fpublicar",
		);
	});
});

describe("/auth/celular legacy login", () => {
	it("renders the SMS code form and a link back to usuario + contraseña", async () => {
		const { container } = render(
			await AuthCelularPage({ searchParams: Promise.resolve({ redirect: "/publicar" }) }),
		);

		expect(container.querySelector('input[name="phone"]')).not.toBeNull();
		expect(screen.getByRole("button", { name: "Enviar código SMS" })).toBeTruthy();
		expect(enlace("Entrar con usuario y contraseña")).toBe("/auth?redirect=%2Fpublicar");
	});
});
