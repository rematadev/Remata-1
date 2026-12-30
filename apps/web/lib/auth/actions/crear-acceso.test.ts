import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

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

import { crearAcceso } from "./crear-acceso";
import { initialCrearAccesoActionState } from "./crear-acceso-state";

type ErrorAuth = { message: string; code?: string; status?: number };
type RespuestaRpc = { data: unknown; error: { message: string } | null };

const REVISAR = "Revisá los datos marcados.";
const FILTRADA = "Esa contraseña apareció en filtraciones de datos. Elegí otra.";

function tokenConAmr(amr: { method: string; timestamp: number }[]) {
	const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString("base64url");
	return `${parte({ alg: "HS256" })}.${parte({ sub: "user-1", amr })}.firma`;
}

const ahora = () => Math.floor(Date.now() / 1000);

type PerfilFalso = {
	nombre_usuario: string | null;
	nombre: string | null;
	apellido: string | null;
	email: string | null;
	debe_cambiar_contrasena?: boolean;
};

const DATOS = { nombre: "Diego", apellido: "Suárez", email: "diego@example.com" };
const COLUMNAS = "nombre_usuario, nombre, apellido, email, debe_cambiar_contrasena";

class ServidorFalso {
	cuenta = { data: true, error: null as { message: string } | null };
	pasos: unknown[] = [];
	usuario: { id: string } | null = { id: "user-1" };
	accessToken = tokenConAmr([{ method: "otp", timestamp: ahora() - 10 }]);
	perfil: PerfilFalso | null = { ...DATOS, nombre_usuario: null };
	errorPerfil: { message: string } | null = null;
	respuestaRpc: RespuestaRpc | null = null;
	errorUpdate: ErrorAuth | null = null;
	errorMarcar: { message: string } | null = null;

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
		updateUser: (args: unknown) => {
			this.pasos.push(["updateUser", args]);
			return Promise.resolve({
				data: { user: this.errorUpdate ? null : { id: "user-1" } },
				error: this.errorUpdate,
			});
		},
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
						return Promise.resolve({
							data: this.errorPerfil ? null : this.perfil,
							error: this.errorPerfil,
						});
					},
				}),
			}),
		};
	}

	rpc(fn: string, args?: { p_nombre_usuario: string }) {
		if (fn === "marcar_contrasena_actualizada") {
			this.pasos.push(["admin.rpc", fn, args]);
			return Promise.resolve({ data: null, error: this.errorMarcar });
		}

		if (!args) throw new Error("faltan argumentos");
		this.pasos.push(["rpc", fn, args]);

		if (this.respuestaRpc) {
			return Promise.resolve(this.respuestaRpc);
		}

		if (this.perfil) {
			this.perfil = { ...this.perfil, nombre_usuario: args.p_nombre_usuario };
		}
		return Promise.resolve({
			data: { ok: true, nombre_usuario: args.p_nombre_usuario },
			error: null,
		});
	}
}

function formulario(campos: Record<string, string>): FormData {
	const datos = new FormData();
	for (const [clave, valor] of Object.entries(campos)) {
		datos.set(clave, valor);
	}
	return datos;
}

const VALIDO = {
	nombreUsuario: " Diego_Scz ",
	password: "Remata#2026",
	confirmarPassword: "Remata#2026",
};

function preparar() {
	const servidor = new ServidorFalso();
	createServerMock.mockResolvedValue(servidor);
	createAdminMock.mockReturnValue({ rpc: servidor.rpc.bind(servidor) });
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

describe("crearAcceso", () => {
	it("saves the password before the username and goes to the allowed redirect", async () => {
		const servidor = preparar();

		const estado = await crearAcceso(
			initialCrearAccesoActionState,
			formulario({ ...VALIDO, redirect: "/publicar" }),
		);

		expect(servidor.pasos).toEqual([
			["select", "usuarios", COLUMNAS, "id", "user-1"],
			["updateUser", { password: "Remata#2026" }],
			["admin.rpc", "marcar_contrasena_actualizada", { p_usuario_id: "user-1" }],
			["rpc", "establecer_nombre_usuario", { p_nombre_usuario: "diego_scz" }],
		]);
		expect(estado).toEqual({
			status: "success",
			message: "Listo, ya podés entrar con tu usuario y contraseña.",
			fieldErrors: {},
			nextStepHref: "/publicar",
			nombreUsuarioFijado: "diego_scz",
		});
	});

	it("goes to /subastas without a redirect or with a disallowed one", async () => {
		preparar();
		const sinRedirect = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));
		expect(sinRedirect.nextStepHref).toBe("/subastas");

		preparar();
		const externo = await crearAcceso(
			initialCrearAccesoActionState,
			formulario({ ...VALIDO, redirect: "https://evil.example" }),
		);
		expect(externo.nextStepHref).toBe("/subastas");
	});

	it.each([
		[
			"Ese usuario ya está en uso.",
			"Ese usuario ya está en uso. Elegí otro.",
		],
		[
			"El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.",
			"El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.",
		],
	])("maps the RPC error %j to the username field without fixing the username", async (rpcError, campo) => {
		const servidor = preparar();
		servidor.respuestaRpc = { data: { ok: false, error: rpcError }, error: null };

		const estado = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(servidor.perfil?.nombre_usuario).toBeNull();
		expect(estado).toEqual({
			status: "error",
			message: REVISAR,
			fieldErrors: { nombreUsuario: [campo] },
			nextStepHref: null,
			nombreUsuarioFijado: null,
		});
	});

	it("validates the username and passwords before calling the RPC", async () => {
		const servidor = preparar();

		const estado = await crearAcceso(
			initialCrearAccesoActionState,
			formulario({ nombreUsuario: "a b", password: "corta", confirmarPassword: "otra" }),
		);

		expect(servidor.pasos.filter((paso) => Array.isArray(paso) && paso[0] !== "select")).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: REVISAR,
			fieldErrors: {
				nombreUsuario: [
					"El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.",
				],
				password: [
					"La contraseña necesita al menos 8 caracteres.",
					"Agregá al menos una letra mayúscula.",
					"Agregá al menos un número.",
					"Agregá al menos un símbolo (por ejemplo # ! @ -).",
				],
				confirmarPassword: ["Las contraseñas no coinciden."],
			},
			nextStepHref: null,
			nombreUsuarioFijado: null,
		});
	});

	it("does not fix the username when the password update fails and allows retry", async () => {
		const servidor = preparar();
		servidor.errorUpdate = { message: "weak", code: "weak_password", status: 422 };

		const fallido = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(fallido).toEqual({
			status: "error",
			message: REVISAR,
			fieldErrors: { password: ["La contraseña no cumple los requisitos de seguridad."] },
			nextStepHref: null,
			nombreUsuarioFijado: null,
		});
		expect(servidor.perfil?.nombre_usuario).toBeNull();

		servidor.pasos = [];
		servidor.errorUpdate = null;
		const reintento = await crearAcceso(
			fallido,
			formulario({ ...VALIDO, password: "Remata#2027", confirmarPassword: "Remata#2027" }),
		);

		expect(servidor.pasos).toEqual([
			["select", "usuarios", COLUMNAS, "id", "user-1"],
			["updateUser", { password: "Remata#2027" }],
			["admin.rpc", "marcar_contrasena_actualizada", { p_usuario_id: "user-1" }],
			["rpc", "establecer_nombre_usuario", { p_nombre_usuario: "diego_scz" }],
		]);
		expect(reintento.status).toBe("success");
		expect(reintento.nombreUsuarioFijado).toBe("diego_scz");
	});

	it("maps same_password and unexpected password errors after the username is set", async () => {
		const misma = preparar();
		misma.perfil = { ...DATOS, nombre_usuario: "diego_scz" };
		misma.errorUpdate = { message: "same", code: "same_password", status: 422 };
		const estadoMisma = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));
		expect(estadoMisma).toEqual({
			status: "error",
			message: "La contraseña nueva tiene que ser distinta a la anterior.",
			fieldErrors: { password: ["La contraseña nueva tiene que ser distinta a la anterior."] },
			nextStepHref: null,
			nombreUsuarioFijado: "diego_scz",
		});

		const roto = preparar();
		roto.perfil = { ...DATOS, nombre_usuario: "diego_scz" };
		roto.errorUpdate = { message: "boom", code: "unexpected_failure", status: 500 };
		const estadoRoto = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));
		expect(estadoRoto).toEqual({
			status: "error",
			message:
				"Tu usuario quedó guardado, pero no pudimos guardar tu contraseña. Intentá de nuevo.",
			fieldErrors: {},
			nextStepHref: null,
			nombreUsuarioFijado: "diego_scz",
		});
	});

	it("does nothing without a session", async () => {
		const servidor = preparar();
		servidor.usuario = null;

		const estado = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(servidor.pasos).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Tu sesión venció. Entrá de nuevo con tu código.",
			fieldErrors: {},
			nextStepHref: null,
			nombreUsuarioFijado: null,
		});
	});

	it.each([
		["an SMS code older than 10 minutes", tokenConAmr([{ method: "otp", timestamp: ahora() - 11 * 60 }])],
		["a password-only session", tokenConAmr([{ method: "password", timestamp: ahora() - 10 }])],
		["a malformed token", "no-es-un-token"],
	])("does nothing with %s", async (_caso, accessToken) => {
		const servidor = preparar();
		servidor.accessToken = accessToken;

		const estado = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(servidor.pasos).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Por seguridad, pedí un código nuevo para crear tu acceso.",
			fieldErrors: {},
			nextStepHref: null,
			nombreUsuarioFijado: null,
		});
	});

	it("asks to complete the profile when the account has no usuarios row", async () => {
		const servidor = preparar();
		servidor.perfil = null;

		const estado = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(servidor.pasos).toEqual([["select", "usuarios", COLUMNAS, "id", "user-1"]]);
		expect(estado).toEqual({
			status: "error",
			message: "Primero completá tu perfil.",
			fieldErrors: {},
			nextStepHref: "/auth/completar-perfil",
			nombreUsuarioFijado: null,
		});
	});

	it("reports a failed RPC call as a temporary failure", async () => {
		const servidor = preparar();
		servidor.respuestaRpc = { data: null, error: { message: "boom" } };

		const estado = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(estado).toEqual({
			status: "error",
			message: "No pudimos guardar tu usuario en este momento. Intentá de nuevo en un rato.",
			fieldErrors: {},
			nextStepHref: null,
			nombreUsuarioFijado: null,
		});
	});

	it("goes to completar-datos after success when the account lacks nombre, apellido or email", async () => {
		const servidor = preparar();
		servidor.perfil = { nombre_usuario: null, nombre: null, apellido: null, email: null };

		const estado = await crearAcceso(
			initialCrearAccesoActionState,
			formulario({ ...VALIDO, redirect: "/publicar" }),
		);

		expect(servidor.pasos).toEqual([
			["select", "usuarios", COLUMNAS, "id", "user-1"],
			["updateUser", { password: "Remata#2026" }],
			["admin.rpc", "marcar_contrasena_actualizada", { p_usuario_id: "user-1" }],
			["rpc", "establecer_nombre_usuario", { p_nombre_usuario: "diego_scz" }],
		]);
		expect(estado).toEqual({
			status: "success",
			message: "Listo, ya podés entrar con tu usuario y contraseña.",
			fieldErrors: {},
			nextStepHref: "/auth/completar-datos?redirect=%2Fpublicar",
			nombreUsuarioFijado: "diego_scz",
		});
	});

	it("does not report success nor fix the username when the password mark fails; a retry finishes", async () => {
		const servidor = preparar();
		servidor.errorMarcar = { message: "boom" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const fallido = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(fallido).toEqual({
			status: "error",
			message: "Guardamos tu contraseña, pero no pudimos terminar. Intentá de nuevo.",
			fieldErrors: {},
			nextStepHref: null,
			nombreUsuarioFijado: null,
		});
		expect(servidor.perfil?.nombre_usuario).toBeNull();
		expect(consola).toHaveBeenCalled();

		servidor.errorMarcar = null;
		servidor.errorUpdate = { message: "same", code: "same_password", status: 422 };
		const reintento = await crearAcceso(fallido, formulario(VALIDO));
		expect(reintento.status).toBe("success");
		expect(servidor.perfil?.nombre_usuario).toBe("diego_scz");
		consola.mockRestore();
	});

	it("lets an account with a username retry the same password while the forced change is pending", async () => {
		const servidor = preparar();
		servidor.perfil = { ...DATOS, nombre_usuario: "diego_scz", debe_cambiar_contrasena: true };
		servidor.errorUpdate = { message: "same", code: "same_password", status: 422 };

		const estado = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(estado.status).toBe("success");
		expect(servidor.pasos).toContainEqual(["admin.rpc", "marcar_contrasena_actualizada", { p_usuario_id: "user-1" }]);
	});

	it("shows every failing password rule at once and never updates", async () => {
		const servidor = preparar();

		const estado = await crearAcceso(
			initialCrearAccesoActionState,
			formulario({ ...VALIDO, password: "clave", confirmarPassword: "clave" }),
		);

		expect(servidor.pasos.some((paso) => Array.isArray(paso) && paso[0] === "updateUser")).toBe(false);
		expect(estado.fieldErrors.password).toEqual([
			"La contraseña necesita al menos 8 caracteres.",
			"Agregá al menos una letra mayúscula.",
			"Agregá al menos un número.",
			"Agregá al menos un símbolo (por ejemplo # ! @ -).",
		]);
	});

	it("rejects a leaked password before setting the username or the password", async () => {
		const servidor = preparar();
		filtradaMock.mockResolvedValue(true);

		const estado = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(filtradaMock).toHaveBeenCalledWith("Remata#2026");
		// Only the earlier profile read: no username RPC, no password update, no flag clear.
		expect(servidor.pasos).toEqual([["select", "usuarios", COLUMNAS, "id", "user-1"]]);
		expect(estado).toEqual({
			status: "error",
			message: REVISAR,
			fieldErrors: { password: [FILTRADA] },
			nextStepHref: null,
			nombreUsuarioFijado: null,
		});
	});

	it("keeps an already fixed username when rejecting a leaked password", async () => {
		const servidor = preparar();
		servidor.perfil = { ...DATOS, nombre_usuario: "diego_scz" };
		filtradaMock.mockResolvedValue(true);

		const estado = await crearAcceso(
			initialCrearAccesoActionState,
			formulario({ password: "Remata#2026", confirmarPassword: "Remata#2026" }),
		);

		expect(servidor.pasos).toEqual([["select", "usuarios", COLUMNAS, "id", "user-1"]]);
		expect(estado.fieldErrors).toEqual({ password: [FILTRADA] });
		expect(estado.nombreUsuarioFijado).toBe("diego_scz");
	});

	it.each([
		["the check is unavailable (fail-open)", null],
		["the password is not leaked", false],
	])("sets the username and the password when %s", async (_caso, resultado) => {
		const servidor = preparar();
		filtradaMock.mockResolvedValue(resultado);

		const estado = await crearAcceso(initialCrearAccesoActionState, formulario(VALIDO));

		expect(servidor.pasos).toContainEqual(["updateUser", { password: "Remata#2026" }]);
		expect(estado.status).toBe("success");
	});

	it("goes to completar-datos without a redirect when only the email is missing", async () => {
		const servidor = preparar();
		servidor.perfil = { ...DATOS, email: null, nombre_usuario: "diego_scz" };

		const estado = await crearAcceso(
			initialCrearAccesoActionState,
			formulario({ password: "Remata#2026", confirmarPassword: "Remata#2026" }),
		);

		expect(estado.status).toBe("success");
		expect(estado.nextStepHref).toBe("/auth/completar-datos");
	});
});
