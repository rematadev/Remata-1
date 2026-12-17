import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createServerMock, createAdminMock, filtradaMock } = vi.hoisted(() => ({
	createServerMock: vi.fn(),
	createAdminMock: vi.fn(),
	filtradaMock: vi.fn(),
}));

// Keep the real message; only the HIBP request is replaced.
vi.mock("@/lib/auth/contrasena-filtrada", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/auth/contrasena-filtrada")>()),
	contrasenaFiltrada: filtradaMock,
}));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createServerMock,
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: createAdminMock }));

import { actualizarContrasena } from "./actualizar-contrasena";
import { initialNuevaContrasenaActionState } from "./recuperar-acceso-state";

type ErrorAuth = { message: string; code?: string; status?: number };

const REVISAR = "Revisá los datos marcados.";
const INGRESA_DE_NUEVO = "Por seguridad, ingresá de nuevo para cambiar tu contraseña.";
const VALIDO = { password: "Remata#2026", confirmarPassword: "Remata#2026" };
const FILTRADA = "Esa contraseña apareció en filtraciones de datos. Elegí otra.";

function tokenConAmr(amr: { method: string; timestamp: number }[]) {
	const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString("base64url");
	return `${parte({ alg: "HS256" })}.${parte({ sub: "user-1", amr })}.firma`;
}

const ahora = () => Math.floor(Date.now() / 1000);

class ServidorFalso {
	cuenta = { data: true, error: null as { message: string } | null };
	rpc(fn: string) {
		if (fn !== "mi_cuenta_remata_habilitada") throw new Error(fn);
		return Promise.resolve(this.cuenta);
	}

	pasos: unknown[] = [];
	usuario: { id: string } | null = { id: "user-1" };
	accessToken = tokenConAmr([{ method: "password", timestamp: ahora() - 10 }]);
	errorUpdate: ErrorAuth | null = null;
	errorRpc: { message: string } | null = null;
	errorSignOut: { message: string; code?: string } | null = null;
	perfil: { id: string } | null = { id: "user-1" };

	auth = {
		getUser: () =>
			Promise.resolve({
				data: { user: this.usuario },
				error: this.usuario ? null : { message: "Auth session missing!" },
			}),
		getSession: () =>
			Promise.resolve({
				data: { session: this.usuario ? { access_token: this.accessToken } : null },
				error: null,
			}),
		signOut: (args?: unknown) => {
			this.pasos.push(["signOut", args]);
			return Promise.resolve({ error: this.errorSignOut });
		},
		updateUser: (args: unknown) => {
			this.pasos.push(["updateUser", args]);
			return Promise.resolve({
				data: { user: this.errorUpdate ? null : { id: "user-1" } },
				error: this.errorUpdate,
			});
		},
	};

	rpcAdmin = (fn: string, args: object) => {
		this.pasos.push(["admin.rpc", fn, args]);
		return Promise.resolve({ data: null, error: this.errorRpc });
	};

	schema() {
		return this;
	}

	from(tabla: string) {
		return {
			select: (columnas: string) => ({
				eq: (columna: string, valor: string) => ({
					maybeSingle: () => {
						this.pasos.push(["select", tabla, columnas, columna, valor]);
						return Promise.resolve({ data: this.perfil, error: null });
					},
				}),
			}),
		};
	}
}

function formulario(campos: Record<string, string>): FormData {
	const datos = new FormData();
	for (const [clave, valor] of Object.entries(campos)) {
		datos.set(clave, valor);
	}
	return datos;
}

function preparar() {
	const servidor = new ServidorFalso();
	createServerMock.mockResolvedValue(servidor);
	createAdminMock.mockReturnValue({ rpc: servidor.rpcAdmin });
	return servidor;
}

beforeEach(() => {
	filtradaMock.mockResolvedValue(false);
});

afterEach(() => {
	createServerMock.mockReset();
	createAdminMock.mockReset();
	filtradaMock.mockReset();
});

describe("actualizarContrasena", () => {
	it("updates the password, then clears the flag, then goes to the allowed redirect", async () => {
		const servidor = preparar();

		const estado = await actualizarContrasena(
			initialNuevaContrasenaActionState,
			formulario({ ...VALIDO, redirect: "/publicar" }),
		);

		expect(servidor.pasos).toEqual([
			["updateUser", { password: "Remata#2026" }],
			["admin.rpc", "marcar_contrasena_actualizada", { p_usuario_id: "user-1" }],
			["select", "usuarios", "id", "id", "user-1"],
		]);
		expect(estado).toEqual({
			status: "success",
			message: "Listo, actualizamos tu contraseña.",
			fieldErrors: {},
			nextStepHref: "/publicar",
		});
	});

	it("accepts a recent SMS code session and goes to /subastas without an allowed redirect", async () => {
		const servidor = preparar();
		servidor.accessToken = tokenConAmr([{ method: "otp", timestamp: ahora() - 30 }]);

		const estado = await actualizarContrasena(
			initialNuevaContrasenaActionState,
			formulario({ ...VALIDO, redirect: "https://evil.example" }),
		);

		expect(estado.status).toBe("success");
		expect(estado.nextStepHref).toBe("/subastas");
	});

	it("sends an account without a usuarios row to completar-perfil after the change", async () => {
		const servidor = preparar();
		servidor.perfil = null;

		const estado = await actualizarContrasena(
			initialNuevaContrasenaActionState,
			formulario({ ...VALIDO, redirect: "/publicar" }),
		);

		expect(estado.status).toBe("success");
		expect(estado.nextStepHref).toBe("/auth/completar-perfil?redirect=%2Fpublicar");
	});

	it("does nothing without a session and asks to log in again", async () => {
		const servidor = preparar();
		servidor.usuario = null;

		const estado = await actualizarContrasena(
			initialNuevaContrasenaActionState,
			formulario({ ...VALIDO, redirect: "/perfil" }),
		);

		expect(servidor.pasos).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: INGRESA_DE_NUEVO,
			fieldErrors: {},
			nextStepHref: "/auth?redirect=%2Fperfil",
		});
	});

	it.each([
		["a password sign-in older than 10 minutes", [{ method: "password", timestamp: ahora() - 11 * 60 }]],
		["an SMS code older than 10 minutes", [{ method: "otp", timestamp: ahora() - 11 * 60 }]],
	])("does not update with %s, signs out and asks to log in again", async (_caso, amr) => {
		const servidor = preparar();
		servidor.accessToken = tokenConAmr(amr);

		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));

		// Local scope: only this device's session ends, other devices stay signed in.
		expect(servidor.pasos).toEqual([["signOut", { scope: "local" }]]);
		expect(estado).toEqual({
			status: "error",
			message: INGRESA_DE_NUEVO,
			fieldErrors: {},
			nextStepHref: "/auth",
		});
	});

	it("logs a failed sign-out of a stale session and still asks to log in again", async () => {
		const servidor = preparar();
		servidor.accessToken = tokenConAmr([{ method: "password", timestamp: ahora() - 11 * 60 }]);
		servidor.errorSignOut = { message: "boom", code: "session_not_found" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));

		expect(servidor.pasos).toEqual([["signOut", { scope: "local" }]]);
		expect(consola).toHaveBeenCalledWith(
			"[actualizarContrasena] no se pudo cerrar la sesión vencida",
			{ code: "session_not_found", message: "boom" },
		);
		expect(estado).toEqual({
			status: "error",
			message: INGRESA_DE_NUEVO,
			fieldErrors: {},
			nextStepHref: "/auth",
		});
		consola.mockRestore();
	});

	it("validates the new password with every failing rule and never updates", async () => {
		const servidor = preparar();

		const estado = await actualizarContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "clave-segura", confirmarPassword: "clave-segura" }),
		);

		expect(servidor.pasos).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: REVISAR,
			fieldErrors: {
				password: ["Agregá al menos una letra mayúscula.", "Agregá al menos un número."],
			},
			nextStepHref: null,
		});
	});

	it("maps weak_password to the generic requirements message", async () => {
		const servidor = preparar();
		servidor.errorUpdate = { message: "weak", code: "weak_password", status: 422 };

		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));

		expect(servidor.pasos).toEqual([["updateUser", { password: "Remata#2026" }]]);
		expect(estado).toEqual({
			status: "error",
			message: REVISAR,
			fieldErrors: { password: ["La contraseña no cumple los requisitos de seguridad."] },
			nextStepHref: null,
		});
	});

	it("treats same_password as done: the current password already meets the rule", async () => {
		const servidor = preparar();
		servidor.errorUpdate = { message: "same", code: "same_password", status: 422 };

		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));

		expect(servidor.pasos).toEqual([
			["updateUser", { password: "Remata#2026" }],
			["admin.rpc", "marcar_contrasena_actualizada", { p_usuario_id: "user-1" }],
			["select", "usuarios", "id", "id", "user-1"],
		]);
		expect(estado.status).toBe("success");
	});

	it("reports an unexpected update error without clearing the flag", async () => {
		const servidor = preparar();
		servidor.errorUpdate = { message: "boom", code: "unexpected_failure", status: 500 };

		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));

		expect(servidor.pasos).toEqual([["updateUser", { password: "Remata#2026" }]]);
		expect(estado).toEqual({
			status: "error",
			message: "No pudimos cambiar tu contraseña en este momento. Intentá de nuevo en un rato.",
			fieldErrors: {},
			nextStepHref: null,
		});
	});

	it("reports a failed flag clear so the user can retry", async () => {
		const servidor = preparar();
		servidor.errorRpc = { message: "boom" };

		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));

		expect(estado).toEqual({
			status: "error",
			message: "Guardamos tu contraseña, pero no pudimos terminar. Intentá de nuevo.",
			fieldErrors: {},
			nextStepHref: null,
		});
	});

	it("keeps the flag (fail-closed) and logs without the admin client", async () => {
		const servidor = preparar();
		createAdminMock.mockReturnValue(null);
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));
		expect(servidor.pasos).toEqual([["updateUser", { password: "Remata#2026" }]]);
		expect(estado.message).toBe("Guardamos tu contraseña, pero no pudimos terminar. Intentá de nuevo.");
		expect(consola).toHaveBeenCalled();
		consola.mockRestore();
	});

	it("rejects a leaked password with a field error and never updates", async () => {
		const servidor = preparar();
		filtradaMock.mockResolvedValue(true);

		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));

		expect(filtradaMock).toHaveBeenCalledWith("Remata#2026");
		expect(servidor.pasos).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: REVISAR,
			fieldErrors: { password: [FILTRADA] },
			nextStepHref: null,
		});
	});

	it.each([
		["the check is unavailable (fail-open)", null],
		["the password is not leaked", false],
	])("updates the password when %s", async (_caso, resultado) => {
		const servidor = preparar();
		filtradaMock.mockResolvedValue(resultado);

		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));

		expect(servidor.pasos[0]).toEqual(["updateUser", { password: "Remata#2026" }]);
		expect(estado.status).toBe("success");
	});

	it("reports a missing server client", async () => {
		createServerMock.mockResolvedValue(null);

		const estado = await actualizarContrasena(initialNuevaContrasenaActionState, formulario(VALIDO));

		expect(estado.message).toBe("Cambiar la contraseña no está disponible en este entorno.");
	});
});
