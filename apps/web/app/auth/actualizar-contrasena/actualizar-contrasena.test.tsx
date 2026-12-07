import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { pasos, redirectMock, createServerMock } = vi.hoisted(() => {
	const pasos: string[] = [];
	return {
		pasos,
		redirectMock: vi.fn((destino: string) => {
			pasos.push(`redirect ${destino}`);
			throw new Error(`NEXT_REDIRECT ${destino}`);
		}),
		createServerMock: vi.fn(),
	};
});

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
	redirect: redirectMock,
}));
vi.mock("@/lib/auth/actions/actualizar-contrasena", () => ({ actualizarContrasena: vi.fn() }));
vi.mock("@/lib/auth/actions/iniciar-sesion", () => ({ iniciarSesion: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: createServerMock }));

import AuthPage from "../page";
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
			signOut: () => {
				pasos.push("signOut");
				return Promise.resolve({ error: null });
			},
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
	pasos.length = 0;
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

	it("sends no session to log in again keeping the redirect, without signing out", async () => {
		preparar({ usuario: null });

		await expect(pagina("/perfil")).rejects.toThrow("NEXT_REDIRECT /auth?redirect=%2Fperfil");
		expect(pasos).toEqual(["redirect /auth?redirect=%2Fperfil"]);
	});

	it("signs a session older than 10 minutes out before sending it to log in again", async () => {
		preparar({
			accessToken: tokenConAmr([{ method: "password", timestamp: ahora() - 11 * 60 }]),
		});

		await expect(pagina("/perfil")).rejects.toThrow("NEXT_REDIRECT /auth?redirect=%2Fperfil");
		expect(pasos).toEqual(["signOut", "redirect /auth?redirect=%2Fperfil"]);
	});

	it("does not loop: /auth shows the login form instead of bouncing back (L4)", async () => {
		preparar({
			accessToken: tokenConAmr([{ method: "password", timestamp: ahora() - 11 * 60 }]),
		});
		await expect(pagina("/perfil")).rejects.toThrow("NEXT_REDIRECT /auth?redirect=%2Fperfil");

		render(await AuthPage({ searchParams: Promise.resolve({ redirect: "/perfil" }) }));

		expect(screen.getByLabelText("Usuario")).toBeTruthy();
		expect(screen.getByLabelText("Contraseña")).toBeTruthy();
		expect(pasos).toEqual(["signOut", "redirect /auth?redirect=%2Fperfil"]);
		expect(redirectMock).toHaveBeenCalledTimes(1);
	});
});
