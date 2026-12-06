import { afterEach, describe, expect, it, vi } from "vitest";

const { createServerMock } = vi.hoisted(() => ({ createServerMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createServerMock,
}));

import { completarDatos } from "./completar-datos";
import { initialCompletarDatosActionState } from "./completar-datos-state";

type ErrorDb = { message: string; code?: string };

class ServidorFalso {
	usuario: { id: string } | null = { id: "user-1" };
	actualizaciones: unknown[] = [];
	errorUpdate: ErrorDb | null = null;
	filasActualizadas = 1;

	auth = {
		getUser: () =>
			Promise.resolve({
				data: { user: this.usuario },
				error: this.usuario ? null : { message: "Auth session missing!" },
			}),
	};

	schema() {
		return this;
	}

	from(tabla: string) {
		return {
			update: (valores: unknown) => ({
				eq: (columna: string, valor: string) => ({
					select: (columnas: string) => {
						this.actualizaciones.push([tabla, valores, columna, valor, columnas]);
						return Promise.resolve({
							data: this.errorUpdate
								? null
								: Array.from({ length: this.filasActualizadas }, () => ({ id: valor })),
							error: this.errorUpdate,
						});
					},
				}),
			}),
		};
	}
}

function preparar() {
	const servidor = new ServidorFalso();
	createServerMock.mockResolvedValue(servidor);
	return servidor;
}

function formulario(campos: Record<string, string>): FormData {
	const datos = new FormData();
	for (const [clave, valor] of Object.entries(campos)) {
		datos.set(clave, valor);
	}
	return datos;
}

const VALIDO = {
	nombre: " Diego ",
	apellido: "Suárez",
	email: " Diego@Example.com ",
	ciudad: "La Paz",
	zona: " Sopocachi ",
	mostrarTelefono: "on",
};

afterEach(() => {
	createServerMock.mockReset();
});

describe("completarDatos", () => {
	it("updates the own usuarios row and goes to the allowed redirect", async () => {
		const servidor = preparar();

		const estado = await completarDatos(
			initialCompletarDatosActionState,
			formulario({ ...VALIDO, redirect: "/mis-ordenes?tab=ganadas" }),
		);

		expect(servidor.actualizaciones).toEqual([
			[
				"usuarios",
				{
					nombre: "Diego",
					apellido: "Suárez",
					email: "diego@example.com",
					ciudad: "La Paz",
					zona: "Sopocachi",
					mostrar_telefono: true,
				},
				"id",
				"user-1",
				"id",
			],
		]);
		expect(estado).toEqual({
			status: "success",
			message: "Listo, tus datos quedaron guardados.",
			fieldErrors: {},
			redirectTo: "/mis-ordenes?tab=ganadas",
		});
	});

	it("goes to /subastas without a redirect or with a disallowed one, and hides the phone by default", async () => {
		const servidor = preparar();

		const sinRedirect = await completarDatos(
			initialCompletarDatosActionState,
			formulario({ nombre: "Diego", apellido: "Suárez", email: "diego@example.com" }),
		);
		const externo = await completarDatos(
			initialCompletarDatosActionState,
			formulario({ ...VALIDO, redirect: "https://malo.example" }),
		);

		expect(sinRedirect.redirectTo).toBe("/subastas");
		expect(externo.redirectTo).toBe("/subastas");
		expect(servidor.actualizaciones[0]).toEqual([
			"usuarios",
			{
				nombre: "Diego",
				apellido: "Suárez",
				email: "diego@example.com",
				ciudad: null,
				zona: null,
				mostrar_telefono: false,
			},
			"id",
			"user-1",
			"id",
		]);
	});

	it("rejects a request without a session without writing", async () => {
		const servidor = preparar();
		servidor.usuario = null;

		const estado = await completarDatos(initialCompletarDatosActionState, formulario(VALIDO));

		expect(servidor.actualizaciones).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Tu sesión ya no está activa. Volvé a entrar.",
			fieldErrors: {},
			redirectTo: null,
		});
	});

	it("returns the schema messages without writing", async () => {
		const servidor = preparar();

		const estado = await completarDatos(
			initialCompletarDatosActionState,
			formulario({ nombre: "", apellido: "R", email: "diego", zona: "z".repeat(61) }),
		);

		expect(servidor.actualizaciones).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: {
				nombre: ["Ingresá tu nombre."],
				apellido: [
					"Tu apellido tiene que tener entre 2 y 40 letras (podés usar espacios, apóstrofo o guion).",
				],
				email: ["Ingresá un email válido."],
				zona: ["La zona puede tener hasta 60 caracteres."],
			},
			redirectTo: null,
		});
	});

	it("maps a taken email to the email field", async () => {
		const servidor = preparar();
		servidor.errorUpdate = {
			message: 'duplicate key value violates unique constraint "usuarios_email_key"',
			code: "23505",
		};

		const estado = await completarDatos(initialCompletarDatosActionState, formulario(VALIDO));

		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: { email: ["Ese email ya está en uso."] },
			redirectTo: null,
		});
	});

	it("maps an invalid city from the database to the ciudad field", async () => {
		const servidor = preparar();
		servidor.errorUpdate = {
			message: 'new row for relation "usuarios" violates check constraint "usuarios_ciudad_chk"',
			code: "23514",
		};

		const estado = await completarDatos(initialCompletarDatosActionState, formulario(VALIDO));

		expect(estado.fieldErrors).toEqual({ ciudad: ["Elegí una ciudad de la lista."] });
	});

	it("reports a generic error for other database failures", async () => {
		const servidor = preparar();
		servidor.errorUpdate = { message: "connection reset" };

		const estado = await completarDatos(initialCompletarDatosActionState, formulario(VALIDO));

		expect(estado).toEqual({
			status: "error",
			message: "No pudimos guardar tus datos. Intentá de nuevo en un rato.",
			fieldErrors: {},
			redirectTo: null,
		});
	});

	it("asks to complete the profile when the account has no usuarios row", async () => {
		const servidor = preparar();
		servidor.filasActualizadas = 0;

		const estado = await completarDatos(
			initialCompletarDatosActionState,
			formulario({ ...VALIDO, redirect: "/publicar" }),
		);

		expect(estado).toEqual({
			status: "error",
			message: "Primero completá tu perfil.",
			fieldErrors: {},
			redirectTo: "/auth/completar-perfil?redirect=%2Fpublicar",
		});
	});
});
