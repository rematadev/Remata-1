import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { redirectMock, getCurrentUserMock } = vi.hoisted(() => ({
	redirectMock: vi.fn((destino: string) => {
		throw new Error(`NEXT_REDIRECT ${destino}`);
	}),
	getCurrentUserMock: vi.fn(),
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

import RecuperarPage from "./page";
import RecuperarCodigoPage from "./codigo/page";
import NuevaContrasenaPage from "../nueva-contrasena/page";

afterEach(() => {
	cleanup();
	redirectMock.mockClear();
	getCurrentUserMock.mockReset();
});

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
		expect(container.textContent).not.toMatch(/\+591|\d{8}/);
	});

	it("goes back to the first step without a username", async () => {
		await expect(
			RecuperarCodigoPage({ searchParams: Promise.resolve({}) }),
		).rejects.toThrow("NEXT_REDIRECT /auth/recuperar");
	});
});

describe("/auth/nueva-contrasena", () => {
	it("sends a visitor without a session to /auth", async () => {
		getCurrentUserMock.mockResolvedValue({ status: "anonymous", user: null, message: null });

		await expect(
			NuevaContrasenaPage({ searchParams: Promise.resolve({}) }),
		).rejects.toThrow("NEXT_REDIRECT /auth");
		expect(redirectMock).toHaveBeenCalledWith("/auth");
	});

	it("asks for the new password twice with the signup rules", async () => {
		getCurrentUserMock.mockResolvedValue({
			status: "authenticated",
			message: null,
			user: { id: "user-1", phone: "73333333", profile: null },
		});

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
