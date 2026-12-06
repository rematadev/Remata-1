import { afterEach, describe, expect, it, vi } from "vitest";

const { createServerMock, revalidatePathMock } = vi.hoisted(() => ({
	createServerMock: vi.fn(),
	revalidatePathMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createServerMock,
}));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));

import { actualizarDatosCuenta } from "./actualizar-datos-cuenta";
import { initialActualizarDatosCuentaActionState } from "./actualizar-datos-cuenta-state";

type ErrorDb = { message: string; code?: string };

class ServidorFalso {
	usuario: { id: string } | null = { id: "user-1" };
	actualizaciones: unknown[] = [];
	errorUpdate: ErrorDb | null = null;
	filasActualizadas = 1;
	tienda: { slug: string } | null = null;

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
			select: () => ({
				eq: () => ({
					maybeSingle: () => Promise.resolve({ data: this.tienda, error: null }),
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
	revalidatePathMock.mockReset();
});

describe("actualizarDatosCuenta", () => {
	it("updates nombre, apellido, email, ciudad, zona and mostrar_telefono on the own row, never nombre_completo", async () => {
		const servidor = preparar();

		const estado = await actualizarDatosCuenta(initialActualizarDatosCuentaActionState, formulario(VALIDO));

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
			message: "Tus datos quedaron guardados.",
			fieldErrors: {},
		});
		expect(revalidatePathMock.mock.calls).toEqual([["/perfil"]]);
	});

	it("hides the phone when the box is not checked and clears blank optional fields", async () => {
		const servidor = preparar();

		await actualizarDatosCuenta(
			initialActualizarDatosCuentaActionState,
			formulario({ nombre: "Diego", apellido: "Suárez", email: "diego@example.com", ciudad: "", zona: " " }),
		);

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

	it("revalidates the seller's public store too", async () => {
		const servidor = preparar();
		servidor.tienda = { slug: "carla-tech" };

		await actualizarDatosCuenta(initialActualizarDatosCuentaActionState, formulario(VALIDO));

		expect(revalidatePathMock.mock.calls).toEqual([["/perfil"], ["/tiendas/carla-tech"]]);
	});

	it("rejects a request without a session without writing", async () => {
		const servidor = preparar();
		servidor.usuario = null;

		const estado = await actualizarDatosCuenta(initialActualizarDatosCuentaActionState, formulario(VALIDO));

		expect(servidor.actualizaciones).toEqual([]);
		expect(revalidatePathMock).not.toHaveBeenCalled();
		expect(estado).toEqual({
			status: "error",
			message: "Tu sesión ya no está activa. Volvé a entrar.",
			fieldErrors: {},
		});
	});

	it("returns the schema messages without writing", async () => {
		const servidor = preparar();

		const estado = await actualizarDatosCuenta(
			initialActualizarDatosCuentaActionState,
			formulario({ nombre: "", apellido: "Suárez", email: "diego", ciudad: "Madrid" }),
		);

		expect(servidor.actualizaciones).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: {
				nombre: ["Ingresá tu nombre."],
				email: ["Ingresá un email válido."],
				ciudad: ["Elegí una ciudad de la lista."],
			},
		});
	});

	it("maps a taken email to the email field", async () => {
		const servidor = preparar();
		servidor.errorUpdate = {
			message: 'duplicate key value violates unique constraint "usuarios_email_key"',
			code: "23505",
		};

		const estado = await actualizarDatosCuenta(initialActualizarDatosCuentaActionState, formulario(VALIDO));

		expect(revalidatePathMock).not.toHaveBeenCalled();
		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: { email: ["Ese email ya está en uso."] },
		});
	});

	it("maps an invalid city from the database to the ciudad field", async () => {
		const servidor = preparar();
		servidor.errorUpdate = {
			message: 'new row for relation "usuarios" violates check constraint "usuarios_ciudad_chk"',
			code: "23514",
		};

		const estado = await actualizarDatosCuenta(initialActualizarDatosCuentaActionState, formulario(VALIDO));

		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: { ciudad: ["Elegí una ciudad de la lista."] },
		});
	});

	it("reports a generic error for other database failures", async () => {
		const servidor = preparar();
		servidor.errorUpdate = { message: "connection reset" };

		const estado = await actualizarDatosCuenta(initialActualizarDatosCuentaActionState, formulario(VALIDO));

		expect(estado).toEqual({
			status: "error",
			message: "No pudimos guardar tus datos. Intentá de nuevo en un rato.",
			fieldErrors: {},
		});
	});

	it("asks to complete the profile when the account has no usuarios row", async () => {
		const servidor = preparar();
		servidor.filasActualizadas = 0;

		const estado = await actualizarDatosCuenta(initialActualizarDatosCuentaActionState, formulario(VALIDO));

		expect(revalidatePathMock).not.toHaveBeenCalled();
		expect(estado).toEqual({
			status: "error",
			message: "Primero completá tu perfil.",
			fieldErrors: {},
		});
	});
});
