import { cleanup, render, screen } from "@testing-library/react";

const { leerAlta } = vi.hoisted(() => ({ leerAlta: vi.fn<() => Promise<{ estado: string; datosPendientes?: boolean; nombreSugerido?: string }>>(async () => ({ estado: 'sin-sesion' })) }));
vi.mock('@/lib/auth/alta', () => ({
	leerAlta,
	rutaAlta: (path: string, destino?: string) => destino ? `${path}?redirect=${encodeURIComponent(destino)}` : path,
}));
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
vi.mock("@/lib/auth/actions/crear-acceso", () => ({ crearAcceso: vi.fn() }));
vi.mock("@/lib/auth/actions/check-nombre-usuario", () => ({
	checkNombreUsuarioDisponible: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: createServerMock }));

import { checkNombreUsuarioDisponible } from "@/lib/auth/actions/check-nombre-usuario";
import { crearAcceso } from "@/lib/auth/actions/crear-acceso";
import { enviarDosVeces, escribir } from "../probar-envio.test-util";
import { CrearAccesoForm } from "./crear-acceso-form";
import CrearAccesoPage from "./page";

const ahora = () => Math.floor(Date.now() / 1000);

function tokenConAmr(amr: { method: string; timestamp: number }[]) {
	const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString("base64url");
	return `${parte({ alg: "HS256" })}.${parte({ sub: "user-1", amr })}.firma`;
}

function preparar({
	usuario = { id: "user-1" } as { id: string } | null,
	accessToken = tokenConAmr([{ method: "otp", timestamp: ahora() - 10 }]),
	perfil = { nombre_usuario: null } as { nombre_usuario: string | null } | null,
} = {}) {
	const tablas = {
		from: () => ({
			select: () => ({
				eq: () => ({ maybeSingle: () => Promise.resolve({ data: perfil, error: null }) }),
			}),
		}),
	};
	createServerMock.mockResolvedValue({
		schema: () => tablas,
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
	CrearAccesoPage({ searchParams: Promise.resolve(redirect ? { redirect } : {}) });

afterEach(() => {
	cleanup();
	redirectMock.mockClear();
	createServerMock.mockReset();
});

describe("/auth/crear-acceso", () => {
	it('renders the suggested username and password confirmation without a normal session', async () => {
		leerAlta.mockResolvedValueOnce({ estado: 'ok', datosPendientes: false, nombreSugerido: 'diego_scz' });
		render(await pagina('/publicar'));
		expect(screen.getByLabelText<HTMLInputElement>('Nombre de usuario').value).toBe('diego_scz');
		expect(screen.getByLabelText('Confirmar contraseña')).toBeTruthy();
		expect(createServerMock).not.toHaveBeenCalled();
	});
	it("asks for username and password twice for an account without a username", async () => {
		preparar();

		const { container } = render(await pagina("/perfil"));

		expect(screen.getByLabelText("Nombre de usuario").getAttribute("name")).toBe("nombreUsuario");
		expect(screen.getByLabelText("Contraseña").getAttribute("type")).toBe("password");
		expect(screen.getByLabelText("Confirmar contraseña").getAttribute("name")).toBe(
			"confirmarPassword",
		);
		expect(container.querySelector<HTMLInputElement>('input[name="redirect"]')?.value).toBe(
			"/perfil",
		);
	});

	it("shows an already stored username as fixed and asks only for the password", async () => {
		preparar({ perfil: { nombre_usuario: "diego_scz" } });

		const { container } = render(await pagina());

		expect(container.querySelector('input[name="nombreUsuario"]')).toBeNull();
		expect(screen.getByText("diego_scz")).toBeTruthy();
		expect(screen.getByLabelText("Contraseña")).toBeTruthy();
	});

	it.each([
		["no session", { usuario: null }],
		["an SMS code older than 10 minutes", { accessToken: tokenConAmr([{ method: "otp", timestamp: ahora() - 11 * 60 }]) }],
		["a password-only session", { accessToken: tokenConAmr([{ method: "password", timestamp: ahora() - 10 }]) }],
	])("sends %s to the SMS code entry", async (_caso, opciones) => {
		preparar(opciones);

		await expect(pagina("/perfil")).rejects.toThrow(
			"NEXT_REDIRECT /auth/celular?redirect=%2Fperfil",
		);
	});

	it("sends an account without a usuarios row to completar-perfil", async () => {
		preparar({ perfil: null });

		await expect(pagina()).rejects.toThrow("NEXT_REDIRECT /auth/completar-perfil");
	});
});

describe("CrearAccesoForm: envío", () => {
	it("sends the credentials once and shows the failure", async () => {
		vi.mocked(checkNombreUsuarioDisponible).mockResolvedValue({ status: "idle", message: null, nombreUsuario: "" });
		render(<CrearAccesoForm redirect="/perfil" nombreUsuarioActual={null} />);
		escribir("Nombre de usuario", "diego_scz");
		escribir("Contraseña", "Remata#2026");
		escribir("Confirmar contraseña", "Remata#2026");

		const mandado = await enviarDosVeces(vi.mocked(crearAcceso), "Guardar y entrar", "Guardando...", {
			status: "error", message: "No pudimos guardar tu acceso.", fieldErrors: {}, nextStepHref: null, nombreUsuarioFijado: null,
		});

		expect(mandado).toEqual([
			["redirect", "/perfil"],
			["nombreUsuario", "diego_scz"],
			["password", "Remata#2026"],
			["confirmarPassword", "Remata#2026"],
		]);
		expect(screen.getByRole("alert")).toHaveTextContent("No pudimos guardar tu acceso.");
	});
});
