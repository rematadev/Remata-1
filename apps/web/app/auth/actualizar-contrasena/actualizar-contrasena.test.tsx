import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { redirectMock, createServerMock } = vi.hoisted(() => ({
	redirectMock: vi.fn((destino: string) => {
		throw new Error(`NEXT_REDIRECT ${destino}`);
	}),
	createServerMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
	redirect: redirectMock,
}));
vi.mock("@/lib/auth/actions/actualizar-contrasena", () => ({ actualizarContrasena: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: createServerMock }));

import ActualizarContrasenaPage from "./page";

const ahora = () => Math.floor(Date.now() / 1000);

function tokenConAmr(amr: { method: string; timestamp: number }[]) {
	const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString("base64url");
	return `${parte({ alg: "HS256" })}.${parte({ sub: "user-1", amr })}.firma`;
}

function preparar({
	usuario = { id: "user-1" } as { id: string } | null,
	accessToken = tokenConAmr([{ method: "password", timestamp: ahora() - 10 }]),
} = {}) {
	createServerMock.mockResolvedValue({
		auth: {
			getUser: () => Promise.resolve({ data: { user: usuario }, error: null }),
			getSession: () =>
				Promise.resolve({
					data: { session: usuario ? { access_token: accessToken } : null },
					error: null,
				}),
		},
	});
}

const pagina = (redirect?: string) =>
	ActualizarContrasenaPage({ searchParams: Promise.resolve(redirect ? { redirect } : {}) });

afterEach(() => {
	cleanup();
	redirectMock.mockClear();
	createServerMock.mockReset();
});

describe("/auth/actualizar-contrasena", () => {
	it.each([
		["a recent password sign-in", "password"],
		["a recent SMS code", "otp"],
	])("asks for the new password twice with %s", async (_caso, method) => {
		preparar({ accessToken: tokenConAmr([{ method, timestamp: ahora() - 10 }]) });

		const { container } = render(await pagina("/perfil"));

		const password = screen.getByLabelText("Contraseña nueva");
		expect(password.getAttribute("name")).toBe("password");
		expect(password.getAttribute("type")).toBe("password");
		expect(screen.getByLabelText("Confirmar contraseña").getAttribute("name")).toBe(
			"confirmarPassword",
		);
		expect(screen.getByRole("list", { name: "Requisitos de la contraseña" })).toBeTruthy();
		expect(container.querySelector<HTMLInputElement>('input[name="redirect"]')?.value).toBe(
			"/perfil",
		);
	});

	it.each([
		["no session", { usuario: null }],
		["a sign-in older than 10 minutes", { accessToken: tokenConAmr([{ method: "password", timestamp: ahora() - 11 * 60 }]) }],
	])("sends %s to log in again keeping the redirect", async (_caso, opciones) => {
		preparar(opciones);

		await expect(pagina("/perfil")).rejects.toThrow("NEXT_REDIRECT /auth?redirect=%2Fperfil");
	});
});
