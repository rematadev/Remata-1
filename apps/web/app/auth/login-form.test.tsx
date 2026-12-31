import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
	redirect: vi.fn(),
}));

vi.mock("@/lib/auth/actions/iniciar-sesion", () => ({ iniciarSesion: vi.fn() }));
vi.mock("@/lib/auth/actions/request-phone-otp", () => ({ requestPhoneOtp: vi.fn() }));
vi.mock("@/lib/auth/actions/verify-phone-otp", () => ({ verifyPhoneOtp: vi.fn() }));

import { iniciarSesion } from "@/lib/auth/actions/iniciar-sesion";
import { requestPhoneOtp } from "@/lib/auth/actions/request-phone-otp";
import { verifyPhoneOtp } from "@/lib/auth/actions/verify-phone-otp";
import { enviarDosVeces, escribir } from "./probar-envio.test-util";
import { LoginForm } from "./login-form";
import { PhoneForm } from "./phone-form";
import { VerifyOtpForm } from "./verificar/verify-otp-form";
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
		expect(screen.getByText(/Si no llega, esperá unos minutos antes de pedir otro\./)).toBeTruthy();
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

describe("ingreso y celular: envío", () => {
	it("LoginForm sends the credentials once and shows the failure", async () => {
		render(<LoginForm redirect="/publicar" />);
		escribir("Usuario", "diego_scz");
		escribir("Contraseña", "Remata#2026");

		const mandado = await enviarDosVeces(vi.mocked(iniciarSesion), "Ingresar", "Ingresando...", {
			status: "error", message: "Usuario o contraseña incorrectos.", nextStepHref: null, usuario: "diego_scz",
		});

		expect(mandado).toEqual([["redirect", "/publicar"], ["usuario", "diego_scz"], ["password", "Remata#2026"]]);
		expect(screen.getByRole("alert")).toHaveTextContent("Usuario o contraseña incorrectos.");
	});

	it("PhoneForm sends the phone once and shows the failure", async () => {
		render(<PhoneForm redirect="/publicar" />);
		escribir("Celular", "72222299");

		const mandado = await enviarDosVeces(vi.mocked(requestPhoneOtp), "Enviar código SMS", "Enviando código...", {
			status: "error", message: "Todavía no activamos el envío.", fieldErrors: {}, nextStepHref: null, phone: "72222299",
		});

		expect(mandado).toEqual([["redirect", "/publicar"], ["phone", "72222299"]]);
		expect(screen.getByText("Todavía no activamos el envío.")).toBeTruthy();
		expect(screen.getByLabelText("Celular")).toHaveValue("72222299");
	});

	it("VerifyOtpForm sends the code once and shows the failure", async () => {
		render(<VerifyOtpForm phone="72222299" redirect="/publicar" modo="registro" />);
		escribir("Código de verificación", "012345");

		const mandado = await enviarDosVeces(vi.mocked(verifyPhoneOtp), "Verificar código", "Verificando...", {
			status: "error", message: "El código venció.", fieldErrors: {}, redirectTo: null, requiresProfileCompletion: false,
		});

		expect(mandado).toEqual([
			["phone", "72222299"],
			["redirect", "/publicar"],
			["modo", "registro"],
			["code", "012345"],
		]);
		expect(screen.getByText("El código venció.")).toBeTruthy();
	});
});
