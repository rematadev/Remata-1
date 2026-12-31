import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
vi.mock("@/lib/auth/actions/completar-datos", () => ({ completarDatos: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: createServerMock }));

import { completarDatos } from "@/lib/auth/actions/completar-datos";
import { enviarDosVeces, escribir } from "../probar-envio.test-util";
import { CompletarDatosForm } from "./completar-datos-form";
import CompletarDatosPage from "./page";

type Perfil = {
	nombre: string | null;
	apellido: string | null;
	email: string | null;
	ciudad: string | null;
	zona: string | null;
	mostrar_telefono: boolean;
};

const SIN_DATOS: Perfil = {
	nombre: null,
	apellido: null,
	email: null,
	ciudad: null,
	zona: null,
	mostrar_telefono: false,
};

function preparar({
	usuario = { id: "user-1" } as { id: string } | null,
	perfil = SIN_DATOS as Perfil | null,
	error = null as { message: string } | null,
} = {}) {
	const consultas: unknown[] = [];
	const tablas = {
		from: (tabla: string) => ({
			select: (columnas: string) => ({
				eq: (columna: string, valor: string) => ({
					maybeSingle: () => {
						consultas.push([tabla, columnas, columna, valor]);
						return Promise.resolve({ data: error ? null : perfil, error });
					},
				}),
			}),
		}),
	};
	createServerMock.mockResolvedValue({
		schema: () => tablas,
		auth: {
			getUser: () => Promise.resolve({ data: { user: usuario }, error: null }),
		},
	});
	return consultas;
}

const pagina = (redirect?: string) =>
	CompletarDatosPage({ searchParams: Promise.resolve(redirect ? { redirect } : {}) });

afterEach(() => {
	cleanup();
	redirectMock.mockClear();
	createServerMock.mockReset();
});

describe("/auth/completar-datos", () => {
	it("asks for the account data with the redirect, without seller or username fields", async () => {
		const consultas = preparar();

		const { container } = render(await pagina("/mis-ordenes"));

		expect(consultas).toEqual([
			["usuarios", "nombre, apellido, email, ciudad, zona, mostrar_telefono", "id", "user-1"],
		]);
		expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("");
		expect((screen.getByLabelText("Apellido") as HTMLInputElement).value).toBe("");
		expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("");
		expect((screen.getByLabelText("Ciudad (opcional)") as HTMLSelectElement).options[1]?.value).toBe(
			"Santa Cruz de la Sierra",
		);
		expect(
			(screen.getByLabelText("Mostrar mi celular en mi perfil y tienda") as HTMLInputElement).checked,
		).toBe(false);
		expect(container.querySelector<HTMLInputElement>('input[name="redirect"]')?.value).toBe(
			"/mis-ordenes",
		);
		expect(container.querySelector('input[name="storeSlug"]')).toBeNull();
		expect(container.querySelector('input[name="nombreUsuario"]')).toBeNull();
		expect(screen.queryByRole("switch")).toBeNull();
	});

	it("prefills whatever the account already has", async () => {
		preparar({
			perfil: {
				nombre: "Diego",
				apellido: null,
				email: null,
				ciudad: "Tarija",
				zona: "Centro",
				mostrar_telefono: true,
			},
		});

		render(await pagina());

		expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Diego");
		expect((screen.getByLabelText("Apellido") as HTMLInputElement).value).toBe("");
		expect((screen.getByLabelText("Ciudad (opcional)") as HTMLSelectElement).value).toBe("Tarija");
		expect((screen.getByLabelText("Zona (opcional)") as HTMLInputElement).value).toBe("Centro");
		expect(
			(screen.getByLabelText("Mostrar mi celular en mi perfil y tienda") as HTMLInputElement).checked,
		).toBe(true);
	});

	it("sends a visitor without a session to /auth with the redirect", async () => {
		preparar({ usuario: null });

		await expect(pagina("/perfil")).rejects.toThrow("NEXT_REDIRECT /auth?redirect=%2Fperfil");
	});

	it("sends an account without a usuarios row to completar-perfil", async () => {
		preparar({ perfil: null });

		await expect(pagina("/perfil")).rejects.toThrow(
			"NEXT_REDIRECT /auth/completar-perfil?redirect=%2Fperfil",
		);
	});

	it.each([
		["/publicar", "/publicar"],
		[undefined, "/subastas"],
		["https://malo.example", "/subastas"],
	])("sends a complete account with redirect %j to %s", async (destino, esperado) => {
		preparar({
			perfil: { ...SIN_DATOS, nombre: "Diego", apellido: "Suárez", email: "diego@example.com" },
		});

		await expect(pagina(destino)).rejects.toThrow(`NEXT_REDIRECT ${esperado}`);
	});

	it("shows a retry message when the profile cannot be read", async () => {
		preparar({ error: { message: "boom" } });

		render(await pagina());

		expect(screen.getByRole("alert").textContent).toBe(
			"No pudimos revisar tu cuenta en este momento. Recargá la página en un rato.",
		);
		expect(screen.queryByLabelText("Nombre")).toBeNull();
	});
});

describe("CompletarDatosForm: envío", () => {
	it("sends the data once, shows the failure and keeps what was typed", async () => {
		render(<CompletarDatosForm redirect="/publicar" valoresIniciales={{}} />);
		escribir("Nombre", "Carla");
		escribir("Apellido", "Rojas");
		escribir("Email", "carla@example.com");
		escribir("Ciudad (opcional)", "Santa Cruz de la Sierra");
		escribir("Zona (opcional)", "Equipetrol");
		fireEvent.click(screen.getByLabelText("Mostrar mi celular en mi perfil y tienda"));

		const mandado = await enviarDosVeces(vi.mocked(completarDatos), "Guardar y seguir", "Guardando...", {
			status: "error", message: "No pudimos guardar.", fieldErrors: {}, redirectTo: null,
		});

		expect(mandado).toEqual([
			["redirect", "/publicar"],
			["nombre", "Carla"],
			["apellido", "Rojas"],
			["email", "carla@example.com"],
			["ciudad", "Santa Cruz de la Sierra"],
			["zona", "Equipetrol"],
			["mostrarTelefono", "on"],
		]);
		expect(screen.getByRole("alert")).toHaveTextContent("No pudimos guardar.");
		expect(screen.getByLabelText("Nombre")).toHaveValue("Carla");
	});
});
