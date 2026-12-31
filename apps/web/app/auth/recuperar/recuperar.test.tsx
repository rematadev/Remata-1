import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { redirectMock, getCurrentUserMock, createServerMock } = vi.hoisted(() => ({
	redirectMock: vi.fn((destino: string) => {
		throw new Error(`NEXT_REDIRECT ${destino}`);
	}),
	getCurrentUserMock: vi.fn(),
	createServerMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
	redirect: redirectMock,
}));

vi.mock("@/lib/auth/actions/solicitar-recuperacion", () => ({ solicitarRecuperacion: vi.fn() }));
vi.mock("@/lib/auth/actions/verificar-codigo-recuperacion", () => ({
	verificarCodigoRecuperacion: vi.fn(),
}));
vi.mock("@/lib/auth/actions/establecer-nueva-contrasena", () => ({
	establecerNuevaContrasena: vi.fn(),
}));
vi.mock("@/lib/auth/queries/get-current-user", () => ({ getCurrentUser: getCurrentUserMock }));
vi.mock("@/lib/supabase/recovery", () => ({ createRecoveryClient: createServerMock }));

import { establecerNuevaContrasena } from "@/lib/auth/actions/establecer-nueva-contrasena";
import { solicitarRecuperacion } from "@/lib/auth/actions/solicitar-recuperacion";
import { verificarCodigoRecuperacion } from "@/lib/auth/actions/verificar-codigo-recuperacion";
import { enviarDosVeces, escribir } from "../probar-envio.test-util";
import { CodigoRecuperacionForm, ReenviarCodigoForm } from "./codigo/codigo-form";
import { RecuperarForm } from "./recuperar-form";
import { NuevaContrasenaForm } from "../nueva-contrasena/nueva-contrasena-form";
import RecuperarPage from "./page";
import RecuperarCodigoPage from "./codigo/page";
import NuevaContrasenaPage from "../nueva-contrasena/page";

afterEach(() => {
	cleanup();
	redirectMock.mockClear();
	getCurrentUserMock.mockReset();
	createServerMock.mockReset();
});

function tokenConAmr(amr: { method: string; timestamp: number }[]) {
	const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString("base64url");
	return `${parte({ alg: "HS256" })}.${parte({ sub: "user-1", amr })}.firma`;
}

function sesion(usuario: { id: string } | null, accessToken: string) {
	createServerMock.mockResolvedValue({
		auth: {
			getUser: () =>
				Promise.resolve({
					data: { user: usuario },
					error: usuario ? null : { message: "Auth session missing!" },
				}),
			getSession: () =>
				Promise.resolve({
					data: { session: usuario ? { access_token: accessToken } : null },
					error: null,
				}),
		},
	});
}

const ahora = () => Math.floor(Date.now() / 1000);

function valorOculto(container: HTMLElement, nombre: string) {
	return container.querySelector<HTMLInputElement>(`input[name="${nombre}"]`)?.value;
}

describe("/auth/recuperar", () => {
	it("asks only for the username and keeps the redirect", async () => {
		const { container } = render(
			await RecuperarPage({ searchParams: Promise.resolve({ redirect: "/publicar" }) }),
		);

		const usuario = screen.getByLabelText("Usuario");
		expect(usuario.getAttribute("name")).toBe("usuario");
		expect(usuario.getAttribute("autocomplete")).toBe("username");
		expect(container.querySelector('input[name="phone"]')).toBeNull();
		expect(valorOculto(container, "redirect")).toBe("/publicar");
		expect(screen.getByRole("button", { name: "Enviar código" })).toBeTruthy();
		expect(screen.getByRole("link", { name: "Volver a ingresar" }).getAttribute("href")).toBe(
			"/auth?redirect=%2Fpublicar",
		);
	});
});

describe("/auth/recuperar/codigo", () => {
	it("asks for the 6-digit code, carries only the username and offers a resend", async () => {
		const { container } = render(
			await RecuperarCodigoPage({
				searchParams: Promise.resolve({ usuario: "diego_scz", redirect: "/publicar" }),
			}),
		);

		const codigo = screen.getByLabelText("Código de verificación");
		expect(codigo.getAttribute("name")).toBe("code");
		expect(codigo.getAttribute("autocomplete")).toBe("one-time-code");
		expect(container.querySelector('input[name="phone"]')).toBeNull();
		for (const input of container.querySelectorAll<HTMLInputElement>('input[name="usuario"]')) {
			expect(input.value).toBe("diego_scz");
		}
		expect(container.querySelectorAll('input[name="usuario"]')).toHaveLength(2);
		expect(valorOculto(container, "redirect")).toBe("/publicar");
		expect(screen.getByRole("button", { name: "Verificar código" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Reenviar código" })).toBeTruthy();
		expect(
			screen.getByText("Si el usuario existe, te enviamos un código al celular registrado.", {
				exact: false,
			}),
		).toBeTruthy();
		expect(screen.getByText(/Si no llega, esperá unos minutos antes de pedir otro\./)).toBeTruthy();
		expect(container.textContent).not.toMatch(/\+591|\d{8}/);
	});

	it("goes back to the first step without a username", async () => {
		await expect(
			RecuperarCodigoPage({ searchParams: Promise.resolve({}) }),
		).rejects.toThrow("NEXT_REDIRECT /auth/recuperar");
	});
});

describe("/auth/nueva-contrasena", () => {
	it("sends a visitor without a session to /auth/recuperar", async () => {
		sesion(null, "");

		await expect(
			NuevaContrasenaPage({ searchParams: Promise.resolve({}) }),
		).rejects.toThrow("NEXT_REDIRECT /auth/recuperar");
		expect(redirectMock).toHaveBeenCalledWith("/auth/recuperar");
	});

	it.each([
		["an SMS code older than 10 minutes", [{ method: "otp", timestamp: ahora() - 11 * 60 }]],
		["a password-only session", [{ method: "password", timestamp: ahora() - 10 }]],
		["a malformed token", null],
	])("sends a session with %s to /auth/recuperar", async (_caso, amr) => {
		sesion({ id: "user-1" }, amr ? tokenConAmr(amr) : "no-es-un-token");

		await expect(
			NuevaContrasenaPage({ searchParams: Promise.resolve({ redirect: "/publicar" }) }),
		).rejects.toThrow("NEXT_REDIRECT /auth/recuperar");
		expect(redirectMock).toHaveBeenCalledWith("/auth/recuperar");
	});

	it("asks for the new password twice with the signup rules", async () => {
		sesion({ id: "user-1" }, tokenConAmr([{ method: "otp", timestamp: ahora() - 10 }]));

		const { container } = render(
			await NuevaContrasenaPage({ searchParams: Promise.resolve({ redirect: "/publicar" }) }),
		);

		const password = screen.getByLabelText("Contraseña nueva");
		const confirmar = screen.getByLabelText("Confirmar contraseña");
		expect(password.getAttribute("name")).toBe("password");
		expect(password.getAttribute("type")).toBe("password");
		expect(password.getAttribute("autocomplete")).toBe("new-password");
		expect(confirmar.getAttribute("name")).toBe("confirmarPassword");
		expect(confirmar.getAttribute("type")).toBe("password");
		expect(valorOculto(container, "redirect")).toBe("/publicar");
		expect(screen.getByRole("button", { name: "Guardar contraseña" })).toBeTruthy();
		expect(container.textContent).not.toContain("73333333");
	});
});

describe("recuperación: envío", () => {
	it("RecuperarForm sends the username once, shows the failure and keeps it", async () => {
		render(<RecuperarForm redirect="/publicar" />);
		escribir("Usuario", "diego_scz");

		const mandado = await enviarDosVeces(vi.mocked(solicitarRecuperacion), "Enviar código", "Enviando...", {
			status: "error", message: "No pudimos enviar el código.", nextStepHref: null, usuario: "diego_scz",
		});

		expect(mandado).toEqual([["redirect", "/publicar"], ["usuario", "diego_scz"]]);
		expect(screen.getByRole("alert")).toHaveTextContent("No pudimos enviar el código.");
		expect(screen.getByLabelText("Usuario")).toHaveValue("diego_scz");
	});

	it("CodigoRecuperacionForm sends the code once and shows the failure", async () => {
		render(<CodigoRecuperacionForm usuario="diego_scz" redirect="/publicar" />);
		escribir("Código de verificación", "012345");

		const mandado = await enviarDosVeces(vi.mocked(verificarCodigoRecuperacion), "Verificar código", "Verificando...", {
			status: "error", message: "El código venció.", fieldErrors: {}, nextStepHref: null,
		});

		expect(mandado).toEqual([["usuario", "diego_scz"], ["redirect", "/publicar"], ["code", "012345"]]);
		expect(screen.getByRole("alert")).toHaveTextContent("El código venció.");
	});

	it("ReenviarCodigoForm asks for another code once and shows the failure", async () => {
		render(<ReenviarCodigoForm usuario="diego_scz" redirect="/publicar" />);

		const mandado = await enviarDosVeces(vi.mocked(solicitarRecuperacion), "Reenviar código", "Reenviando...", {
			status: "error", message: "No pudimos enviar el código.", nextStepHref: null, usuario: "diego_scz",
		});

		expect(mandado).toEqual([["usuario", "diego_scz"], ["redirect", "/publicar"]]);
		expect(screen.getByRole("alert")).toHaveTextContent("No pudimos enviar el código.");
	});

	it("NuevaContrasenaForm sends the new password once and shows the failure", async () => {
		render(<NuevaContrasenaForm redirect="/publicar" />);
		escribir("Contraseña nueva", "Remata#2026");
		escribir("Confirmar contraseña", "Remata#2026");

		const mandado = await enviarDosVeces(vi.mocked(establecerNuevaContrasena), "Guardar contraseña", "Guardando...", {
			status: "error", message: "No pudimos cambiarla.", fieldErrors: {}, nextStepHref: null,
		});

		expect(mandado).toEqual([
			["redirect", "/publicar"],
			["password", "Remata#2026"],
			["confirmarPassword", "Remata#2026"],
		]);
		expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cambiarla.");
	});
});
