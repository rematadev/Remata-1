import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
	redirect: vi.fn(),
}));

vi.mock("@/lib/auth/actions/iniciar-sesion", () => ({ iniciarSesion: vi.fn() }));
vi.mock("@/lib/auth/actions/request-phone-otp", () => ({ requestPhoneOtp: vi.fn() }));
vi.mock("@/lib/auth/actions/verify-phone-otp", () => ({ verifyPhoneOtp: vi.fn() }));

import AuthPage from "./page";
import AuthCelularPage from "./celular/page";
import AuthVerificarPage from "./verificar/page";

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

	it("links to recovery, signup and one-time access setup instead of SMS login", async () => {
		render(await AuthPage({ searchParams: Promise.resolve({}) }));

		expect(enlace("¿Olvidaste tu contraseña?")).toBe("/auth/recuperar");
		expect(enlace("Creá una")).toBe("/auth/registro");
		expect(enlace("Crear acceso para una cuenta anterior")).toBe("/auth/celular");
		expect(screen.queryByRole("link", { name: /entrar.*sms/i })).toBeNull();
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
		expect(enlace("Crear acceso para una cuenta anterior")).toBe(
			"/auth/celular?redirect=%2Fpublicar",
		);
	});
});

describe("/auth/celular access setup", () => {
	it("explains one-time credential setup and links back to usuario + contraseña", async () => {
		const { container } = render(
			await AuthCelularPage({ searchParams: Promise.resolve({ redirect: "/publicar" }) }),
		);

		expect(screen.getByRole("heading", { name: "Crear acceso para una cuenta anterior" })).toBeTruthy();
		expect(screen.getByText(/verificá tu celular y elegí un usuario y una contraseña antes de entrar/i)).toBeTruthy();
		expect(container.querySelector('input[name="phone"]')).not.toBeNull();
		expect(screen.getByRole("button", { name: "Enviar código SMS" })).toBeTruthy();
		expect(enlace("Entrar con usuario y contraseña")).toBe("/auth?redirect=%2Fpublicar");
	});
});

describe("/auth/verificar", () => {
	it("does not claim an SMS was sent for the neutral access-setup request", async () => {
		render(await AuthVerificarPage({ searchParams: Promise.resolve({ phone: "72222299", redirect: "/publicar" }) }));

		expect(screen.getByRole("heading", { name: "Verificá tu celular para crear tu acceso" })).toBeTruthy();
		expect(screen.getByText(/si recibiste un sms/i)).toBeTruthy();
		expect(enlace("Cambiarlo")).toBe("/auth/celular?redirect=%2Fpublicar");
	});

	it("keeps signup verification and its change-number link", async () => {
		const { container } = render(await AuthVerificarPage({ searchParams: Promise.resolve({ phone: "72222299", modo: "registro", redirect: "/publicar" }) }));

		expect(screen.getByRole("heading", { name: "Verificá tu celular" })).toBeTruthy();
		expect(screen.getByText(/enviamos un sms/i)).toBeTruthy();
		expect(container.querySelector<HTMLInputElement>('input[name="modo"]')?.value).toBe("registro");
		expect(enlace("Cambiarlo")).toBe("/auth/registro?redirect=%2Fpublicar");
	});
});
