import { afterEach, describe, expect, it, vi } from "vitest";

const { createServerMock, createAdminMock } = vi.hoisted(() => ({
	createServerMock: vi.fn(),
	createAdminMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createServerMock,
}));

vi.mock("@/lib/supabase/admin", () => ({
	createAdminSupabaseClient: createAdminMock,
}));

import { iniciarSesion } from "./iniciar-sesion";
import { initialIniciarSesionActionState } from "./iniciar-sesion-state";

type ErrorAuth = { message: string; code?: string; status?: number };

const INCORRECTOS = "Usuario o contraseña incorrectos.";

class AdminFalso {
	llamadasRpc: unknown[][] = [];
	llamadasUpdate: unknown[][] = [];
	telefono: string | null = "59172222299";
	errorRpc: { message: string } | null = null;
	errorUpdate: { message: string } | null = null;

	from(tabla: string) {
		return {
			update: (valores: object) => ({
				eq: (columna: string, valor: string) => {
					this.llamadasUpdate.push([tabla, valores, columna, valor]);
					return Promise.resolve({ data: null, error: this.errorUpdate });
				},
			}),
		};
	}

	rpc(fn: string, args: object) {
		this.llamadasRpc.push([fn, args]);
		return Promise.resolve({
			data: this.errorRpc ? null : this.telefono,
			error: this.errorRpc,
		});
	}
}

class ServidorFalso {
	llamadasSignIn: unknown[] = [];
	llamadasResend: unknown[] = [];
	errorSignIn: ErrorAuth | null = null;
	errorResend: ErrorAuth | null = null;
	perfil: { id: string } | null = { id: "user-1" };

	auth = {
		signInWithPassword: (args: unknown) => {
			this.llamadasSignIn.push(args);
			return Promise.resolve({
				data: this.errorSignIn
					? { user: null, session: null }
					: { user: { id: "user-1" }, session: { access_token: "t" } },
				error: this.errorSignIn,
			});
		},
		resend: (args: unknown) => {
			this.llamadasResend.push(args);
			return Promise.resolve({ data: {}, error: this.errorResend });
		},
	};

	from(tabla: string) {
		if (tabla !== "usuarios") throw new Error(`tabla inesperada ${tabla}`);
		return {
			select: () => ({
				eq: () => ({
					maybeSingle: () => Promise.resolve({ data: this.perfil, error: null }),
				}),
			}),
		};
	}
}

function formulario(campos: Record<string, string> = {}): FormData {
	const datos = new FormData();
	const valores = { usuario: " Diego_Scz ", password: "Remata#2026", ...campos };
	for (const [clave, valor] of Object.entries(valores)) {
		datos.set(clave, valor);
	}
	return datos;
}

function preparar() {
	const admin = new AdminFalso();
	const servidor = new ServidorFalso();
	createAdminMock.mockReturnValue(admin);
	createServerMock.mockResolvedValue(servidor);
	return { admin, servidor };
}

afterEach(() => {
	createServerMock.mockReset();
	createAdminMock.mockReset();
});

describe("iniciarSesion", () => {
	it("resolves the phone with the admin RPC and signs in with phone + password", async () => {
		const { admin, servidor } = preparar();

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([
			["telefono_de_usuario", { p_nombre_usuario: "diego_scz" }],
		]);
		expect(servidor.llamadasSignIn).toEqual([
			{ phone: "+59172222299", password: "Remata#2026" },
		]);
		expect(servidor.llamadasResend).toEqual([]);
		expect(admin.llamadasUpdate).toEqual([]);
		expect(estado).toEqual({
			status: "success",
			message: "Listo, ingresaste.",
			nextStepHref: "/subastas",
			usuario: "diego_scz",
		});
	});

	it("goes to an allowed redirect target and ignores a disallowed one", async () => {
		preparar();
		const permitido = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ redirect: "/publicar" }),
		);
		expect(permitido.nextStepHref).toBe("/publicar");

		preparar();
		const externo = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ redirect: "https://evil.example" }),
		);
		expect(externo.nextStepHref).toBe("/subastas");
	});

	it("sends a session without profile to completar-perfil keeping the redirect", async () => {
		const { servidor } = preparar();
		servidor.perfil = null;

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ redirect: "/publicar" }),
		);

		expect(estado.status).toBe("success");
		expect(estado.nextStepHref).toBe("/auth/completar-perfil?redirect=%2Fpublicar");
	});

	it("answers an unknown username with the generic message and never signs in", async () => {
		const { admin, servidor } = preparar();
		admin.telefono = null;

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: INCORRECTOS,
			nextStepHref: null,
			usuario: "diego_scz",
		});
	});

	it("answers a wrong password with the same generic message", async () => {
		const { servidor } = preparar();
		servidor.errorSignIn = {
			message: "Invalid login credentials",
			code: "invalid_credentials",
			status: 400,
		};

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(estado).toEqual({
			status: "error",
			message: INCORRECTOS,
			nextStepHref: null,
			usuario: "diego_scz",
		});
	});

	it.each([
		{ usuario: "a b", password: "clave-segura" },
		{ usuario: "ab", password: "clave-segura" },
		{ usuario: "", password: "clave-segura" },
		{ usuario: "diego_scz", password: "" },
	])("answers an invalid input ($usuario) with the generic message without lookups", async (campos) => {
		const { admin, servidor } = preparar();

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario(campos));

		expect(admin.llamadasRpc).toEqual([]);
		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado.status).toBe("error");
		expect(estado.message).toBe(INCORRECTOS);
		expect(estado.nextStepHref).toBeNull();
	});

	it("re-sends the signup code and goes to verification when the phone is not confirmed", async () => {
		const { servidor } = preparar();
		servidor.errorSignIn = {
			message: "Phone not confirmed",
			code: "phone_not_confirmed",
			status: 400,
		};

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ redirect: "/publicar" }),
		);

		expect(servidor.llamadasResend).toEqual([{ type: "sms", phone: "+59172222299" }]);
		expect(estado).toEqual({
			status: "success",
			message: "Tu celular todavía no está verificado. Te enviamos un código al +591 72222299.",
			nextStepHref: "/auth/verificar?phone=72222299&modo=registro&redirect=%2Fpublicar",
			usuario: "diego_scz",
		});
	});

	it("reports a failed resend instead of sending the user to an empty verification", async () => {
		const { servidor } = preparar();
		servidor.errorSignIn = { message: "Phone not confirmed", code: "phone_not_confirmed" };
		servidor.errorResend = { message: "provider down", code: "sms_send_failed" };

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"Tu celular todavía no está verificado y no pudimos enviarte el código. Intentá de nuevo en un rato.",
		);
		expect(estado.nextStepHref).toBeNull();
	});

	it("maps other sign-in errors to a temporary failure", async () => {
		const { servidor } = preparar();
		servidor.errorSignIn = { message: "boom", code: "unexpected_failure", status: 500 };

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato.",
		);
	});

	it("maps a failed phone lookup to a temporary failure without signing in", async () => {
		const { admin, servidor } = preparar();
		admin.errorRpc = { message: "boom" };

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado.message).toBe(
			"No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato.",
		);
	});

	it("reports a missing admin client", async () => {
		const { servidor } = preparar();
		createAdminMock.mockReturnValue(null);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "El inicio de sesión no está disponible en este entorno.",
			nextStepHref: null,
			usuario: "diego_scz",
		});
	});

	it("flags a sign-in with a password that fails the rule and sends it to actualizar-contrasena", async () => {
		const { admin, servidor } = preparar();

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ password: "clave-segura", redirect: "/publicar" }),
		);

		expect(servidor.llamadasSignIn).toEqual([
			{ phone: "+59172222299", password: "clave-segura" },
		]);
		expect(admin.llamadasUpdate).toEqual([
			["usuarios", { debe_cambiar_contrasena: true }, "id", "user-1"],
		]);
		expect(estado).toEqual({
			status: "success",
			message: "Listo, ingresaste. Por seguridad, actualizá tu contraseña.",
			nextStepHref: "/auth/actualizar-contrasena?redirect=%2Fpublicar",
			usuario: "diego_scz",
		});
	});

	it.each(["Remata#2026", "Abcdef1#", "Clave-Segura-9"])(
		"does not flag a compliant password (%s)",
		async (password) => {
			const { admin } = preparar();

			const estado = await iniciarSesion(initialIniciarSesionActionState, formulario({ password }));

			expect(admin.llamadasUpdate).toEqual([]);
			expect(estado.nextStepHref).toBe("/subastas");
		},
	);

	it("still sends a weak password to actualizar-contrasena when the flag write fails", async () => {
		const { admin } = preparar();
		admin.errorUpdate = { message: "boom" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ password: "12345678" }),
		);

		expect(estado.status).toBe("success");
		expect(estado.nextStepHref).toBe("/auth/actualizar-contrasena");
		expect(consola).toHaveBeenCalled();
		consola.mockRestore();
	});

	it("sends a weak password without usuarios row to actualizar-contrasena without writing the flag", async () => {
		const { admin, servidor } = preparar();
		servidor.perfil = null;

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ password: "clave-segura", redirect: "/publicar" }),
		);

		expect(admin.llamadasUpdate).toEqual([]);
		expect(estado.nextStepHref).toBe("/auth/actualizar-contrasena?redirect=%2Fpublicar");
	});

	it("never flags when the sign-in fails", async () => {
		const { admin, servidor } = preparar();
		servidor.errorSignIn = { message: "Invalid login credentials", code: "invalid_credentials" };

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ password: "clave-segura" }),
		);

		expect(admin.llamadasUpdate).toEqual([]);
		expect(estado.message).toBe(INCORRECTOS);
	});

	it("reports a missing server client", async () => {
		const { admin } = preparar();
		createServerMock.mockResolvedValue(null);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([]);
		expect(estado.message).toBe("El inicio de sesión no está disponible en este entorno.");
	});
});
