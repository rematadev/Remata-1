// @vitest-environment node
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const { createPendingMock, createAdminMock, aprobarMock, cookiesMock } = vi.hoisted(() => ({
	createPendingMock: vi.fn(),
	createAdminMock: vi.fn(),
	aprobarMock: vi.fn(),
	cookiesMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: async () => (await createPendingMock())?.client ?? null,
}));
vi.mock("@/lib/supabase/pending", () => ({ createPendingSupabaseClient: createPendingMock }));
vi.mock("@/lib/auth/aprobar-sesion-login", () => ({ aprobarSesionLogin: aprobarMock }));
vi.mock("next/headers", () => ({ cookies: cookiesMock }));

vi.mock("@/lib/supabase/admin", () => ({
	createAdminSupabaseClient: createAdminMock,
}));

import { iniciarSesion } from "./iniciar-sesion";
import { initialIniciarSesionActionState } from "./iniciar-sesion-state";

type ErrorAuth = { message: string; code?: string; status?: number };

const INCORRECTOS = "Usuario o contraseña incorrectos.";
const MUCHOS_CODIGOS = "Pediste muchos códigos seguidos. Esperá un momento e intentá de nuevo.";
const BLOQUEADO = "Demasiados intentos. Esperá 15 minutos e intentá de nuevo.";

class AdminFalso {
	llamadasRpc: unknown[][] = [];
	llamadasUpdate: unknown[][] = [];
	telefono: string | null = "59172222299";
	decision = "confiable";
	errorRpc: { message: string } | null = null;
	errorUpdate: { message: string } | null = null;
	bloqueadoHasta: string | null = null;
	errorReserva: { message: string } | null = null;
	respuestaReserva: unknown = undefined;
	errorLimpiar: { message: string } | null = null;
	errorMarcar: { message: string } | null = null;
	errorLiberar: { message: string } | null = null;
	// Stateful lockout like the database: 5 reserved attempts block the 6th.
	simularBloqueo = false;
	// Ids of the reserved rows still in the table (they count as failures).
	reservas: number[] = [];
	siguienteId = 1;

	get fallos() {
		return this.reservas.length;
	}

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
		switch (fn) {
			case "telefono_de_usuario":
				return Promise.resolve({
					data: this.errorRpc ? null : this.telefono,
					error: this.errorRpc,
				});
			case "reservar_intento_login": {
				if (this.errorReserva) {
					return Promise.resolve({ data: null, error: this.errorReserva });
				}
				if (this.respuestaReserva !== undefined) {
					return Promise.resolve({ data: this.respuestaReserva, error: null });
				}
				const hasta =
					this.simularBloqueo && this.fallos >= 5 ? "2026-12-06T12:15:00Z" : this.bloqueadoHasta;
				if (hasta) {
					return Promise.resolve({ data: { bloqueado: true, hasta }, error: null });
				}
				const id = this.siguienteId;
				this.siguienteId += 1;
				this.reservas.push(id);
				return Promise.resolve({ data: { bloqueado: false, id }, error: null });
			}
			case "limpiar_intentos_login":
				if (!this.errorLimpiar) this.reservas = [];
				return Promise.resolve({ data: null, error: this.errorLimpiar });
			case "liberar_intento_login": {
				const { p_id } = args as { p_id: number };
				if (!this.errorLiberar) this.reservas = this.reservas.filter((id) => id !== p_id);
				return Promise.resolve({ data: null, error: this.errorLiberar });
			}
			case "iniciar_desafio_login":
				return Promise.resolve({ data: this.decision, error: null });
			case "marcar_contrasena_actualizada":
				return Promise.resolve({ data: null, error: this.errorMarcar });
			default:
				throw new Error(`rpc inesperada ${fn}`);
		}
	}
}

const usuarioRpc = { p_nombre_usuario: "diego_scz" };
const rpcReserva = ["reservar_intento_login", usuarioRpc];
const rpcTelefono = ["telefono_de_usuario", usuarioRpc];
const rpcLimpiar = ["limpiar_intentos_login", usuarioRpc];
const rpcDesafio = ["iniciar_desafio_login", expect.objectContaining({
	p_usuario_id: "user-1", p_desafio: expect.stringMatching(/^[0-9a-f]{64}$/),
})];
const rpcLiberar = (id: number) => ["liberar_intento_login", { p_id: id }];

class ServidorFalso {
	llamadasSignIn: unknown[] = [];
	llamadasResend: unknown[] = [];
	errorSignIn: ErrorAuth | null = null;
	errorResend: ErrorAuth | null = null;
	// Per-password sign-in errors (for parallel logins with different outcomes).
	errorPorPassword: Record<string, ErrorAuth> = {};
	sinUsuario = false;
	perfil: { id: string; debe_cambiar_contrasena: boolean } | null = {
		id: "user-1",
		debe_cambiar_contrasena: false,
	};
	columnasPerfil: string[] = [];

	errorOtp: ErrorAuth | null = null;

	auth = {
		signInWithOtp: vi.fn(async () => ({ data: {}, error: this.errorOtp })),
		signInWithPassword: (args: { phone: string; password: string }) => {
			this.llamadasSignIn.push(args);
			const errorSignIn = this.errorPorPassword[args.password] ?? this.errorSignIn;
			return Promise.resolve({
				data:
					errorSignIn || this.sinUsuario
						? { user: null, session: null }
						: { user: { id: "user-1" }, session: { access_token: "t" } },
				error: errorSignIn,
			});
		},
		resend: (args: unknown) => {
			this.llamadasResend.push(args);
			return Promise.resolve({ data: {}, error: this.errorResend });
		},
	};

	schema() {
		return this;
	}

	from(tabla: string) {
		if (tabla !== "usuarios") throw new Error(`tabla inesperada ${tabla}`);
		return {
			select: (columnas: string) => ({
				eq: () => ({
					maybeSingle: () => {
						this.columnasPerfil.push(columnas);
						return Promise.resolve({ data: this.perfil, error: null });
					},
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
	const commit = vi.fn();
	const get = vi.fn();
	const set = vi.fn();
	createPendingMock.mockResolvedValue({ client: servidor, commit });
	aprobarMock.mockResolvedValue(true);
	cookiesMock.mockResolvedValue({ get, set });
	return { admin, servidor, commit, get, set };
}

afterEach(() => vi.resetAllMocks());

describe("iniciarSesion", () => {
	it("reserves the attempt, resolves the phone with the admin RPC, signs in and clears the failures", async () => {
		const { admin, servidor } = preparar();

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLimpiar, rpcDesafio]);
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

	it("answers an unknown username with the generic message, never signs in and keeps the reservation", async () => {
		const { admin, servidor } = preparar();
		admin.telefono = null;

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(servidor.llamadasSignIn).toEqual([]);
		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono]);
		expect(estado).toEqual({
			status: "error",
			message: INCORRECTOS,
			nextStepHref: null,
			usuario: "diego_scz",
		});
	});

	it("answers a wrong password with the same generic message and keeps the reservation", async () => {
		const { admin, servidor } = preparar();
		servidor.errorSignIn = {
			message: "Invalid login credentials",
			code: "invalid_credentials",
			status: 400,
		};

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono]);
		expect(estado).toEqual({
			status: "error",
			message: INCORRECTOS,
			nextStepHref: null,
			usuario: "diego_scz",
		});
	});

	it.each([
		{ campos: { usuario: "a b" }, clave: "a b" },
		{ campos: { usuario: "AB " }, clave: "ab" },
		{ campos: { usuario: "diego_scz", password: "" }, clave: "diego_scz" },
	])(
		"answers an invalid input ($campos.usuario) with the generic message after reserving the attempt",
		async ({ campos, clave }) => {
			const { admin, servidor } = preparar();

			const estado = await iniciarSesion(
				initialIniciarSesionActionState,
				formulario({ password: "clave-segura", ...campos }),
			);

			expect(admin.llamadasRpc).toEqual([["reservar_intento_login", { p_nombre_usuario: clave }]]);
			expect(servidor.llamadasSignIn).toEqual([]);
			expect(estado.status).toBe("error");
			expect(estado.message).toBe(INCORRECTOS);
			expect(estado.nextStepHref).toBeNull();
		},
	);

	it("answers an empty username with the generic message without lookups", async () => {
		const { admin, servidor } = preparar();

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario({ usuario: "  " }));

		expect(admin.llamadasRpc).toEqual([]);
		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado.message).toBe(INCORRECTOS);
	});

	it("answers an invalid input with the generic message when the admin client is missing", async () => {
		const { servidor } = preparar();
		createAdminMock.mockReturnValue(null);

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ usuario: "a b" }),
		);

		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado.message).toBe(INCORRECTOS);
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

	it("does not count an unconfirmed phone as a failed attempt (the password matched)", async () => {
		const { admin, servidor } = preparar();
		servidor.errorSignIn = { message: "Phone not confirmed", code: "phone_not_confirmed" };

		await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.fallos).toBe(0);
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

	it("says too many codes were requested, without claiming one was sent, when the resend hits the limit", async () => {
		const { admin, servidor } = preparar();
		servidor.errorSignIn = { message: "Phone not confirmed", code: "phone_not_confirmed" };
		servidor.errorResend = { message: "rate", code: "over_sms_send_rate_limit", status: 429 };

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(estado).toEqual({
			status: "success",
			message: `Tu celular todavía no está verificado. ${MUCHOS_CODIGOS}`,
			nextStepHref: "/auth/verificar?phone=72222299&modo=registro&envio=limite",
			usuario: "diego_scz",
		});
		expect(admin.fallos).toBe(0);
	});

	it("says too many codes were requested when the login SMS hits the limit", async () => {
		const { admin, servidor, commit, set } = preparar();
		admin.decision = "sms";
		servidor.errorOtp = { message: "rate", code: "over_sms_send_rate_limit", status: 429 };

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(estado).toEqual({ status: "error", message: MUCHOS_CODIGOS, nextStepHref: null, usuario: "diego_scz" });
		expect(admin.fallos).toBe(0);
		expect(commit).not.toHaveBeenCalled();
		expect(set).not.toHaveBeenCalled();
	});

	it("maps other sign-in errors to a temporary failure and releases only this reservation", async () => {
		const { admin, servidor } = preparar();
		servidor.errorSignIn = { message: "boom", code: "unexpected_failure", status: 500 };

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLiberar(1)]);
		expect(admin.fallos).toBe(0);
		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato.",
		);
	});

	it("maps a failed phone lookup to a temporary failure without signing in and releases only this reservation", async () => {
		const { admin, servidor } = preparar();
		admin.errorRpc = { message: "boom" };

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(servidor.llamadasSignIn).toEqual([]);
		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLiberar(1)]);
		expect(admin.fallos).toBe(0);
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

	it("clears a stale flag when the password already meets the rule (L4)", async () => {
		const { admin, servidor } = preparar();
		servidor.perfil = { id: "user-1", debe_cambiar_contrasena: true };

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(servidor.columnasPerfil).toEqual(["id, debe_cambiar_contrasena"]);
		expect(admin.llamadasRpc).toEqual([
			rpcReserva,
			rpcTelefono,
			rpcLimpiar,
			rpcDesafio,
			["marcar_contrasena_actualizada", { p_usuario_id: "user-1" }],
		]);
		expect(admin.llamadasUpdate).toEqual([]);
		expect(estado).toEqual({
			status: "success",
			message: "Listo, ingresaste.",
			nextStepHref: "/subastas",
			usuario: "diego_scz",
		});
	});

	it("still lets a compliant login in when clearing the flag fails, and logs it", async () => {
		const { admin, servidor } = preparar();
		servidor.perfil = { id: "user-1", debe_cambiar_contrasena: true };
		admin.errorMarcar = { message: "boom" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(estado.status).toBe("success");
		expect(estado.nextStepHref).toBe("/subastas");
		expect(consola).toHaveBeenCalled();
		consola.mockRestore();
	});

	it("keeps the flag of a weak password login (sets it, never clears it)", async () => {
		const { admin, servidor } = preparar();
		servidor.perfil = { id: "user-1", debe_cambiar_contrasena: true };

		await iniciarSesion(initialIniciarSesionActionState, formulario({ password: "clave-segura" }));

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLimpiar, rpcDesafio]);
		expect(admin.llamadasUpdate).toEqual([
			["usuarios", { debe_cambiar_contrasena: true }, "id", "user-1"],
		]);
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
		createPendingMock.mockResolvedValue(null);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([]);
		expect(estado.message).toBe("El inicio de sesión no está disponible en este entorno.");
	});
});

describe("password and SMS login", () => {
	const digest = (token: string) => createHash("sha256").update(token).digest("hex");

	it.each([false, true])("sends an opaque challenge without committing (checkboxes=%s)", async (checked) => {
		const { admin, servidor, commit, set } = preparar();
		admin.decision = "sms";
		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario({
			redirect: "/publicar", ...(checked ? { recordar: "on", mantener: "on" } : {}),
		}));

		expect(estado).toEqual({
			status: "success", message: "Te enviamos un código de verificación.",
			nextStepHref: "/auth/login-sms", usuario: "diego_scz",
		});
		expect(servidor.auth.signInWithOtp).toHaveBeenCalledExactlyOnceWith({
			phone: "+59172222299", options: { shouldCreateUser: false },
		});
		expect(set).toHaveBeenCalledTimes(1);
		const token = set.mock.calls[0][1];
		expect(set).toHaveBeenCalledWith("remata-login-desafio", expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), {
			httpOnly: true, secure: false, sameSite: "lax", path: "/", maxAge: 300,
		});
		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLimpiar, ["iniciar_desafio_login", {
			p_usuario_id: "user-1", p_desafio: digest(token), p_equipo: "",
			p_recordar: checked, p_mantener: checked, p_debil: false, p_destino: "/publicar",
		}]]);
		expect(admin.fallos).toBe(0);
		expect(aprobarMock).not.toHaveBeenCalled();
		expect(servidor.columnasPerfil).toEqual([]);
		expect(commit).not.toHaveBeenCalled();
	});

	it("uses a trusted device without renewing it and commits only after approval", async () => {
		const { admin, servidor, commit, get, set } = preparar();
		const token = "a".repeat(42) + "Q";
		get.mockImplementation((name) => name === "remata-login-equipo" ? { value: token } : undefined);
		aprobarMock.mockImplementation(async () => {
			expect(servidor.columnasPerfil).toEqual([]);
			expect(commit).not.toHaveBeenCalled();
			return true;
		});
		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario({ mantener: "on" }));

		expect(estado.nextStepHref).toBe("/subastas");
		expect(admin.llamadasRpc.at(-1)).toEqual(["iniciar_desafio_login", {
			p_usuario_id: "user-1", p_desafio: expect.stringMatching(/^[0-9a-f]{64}$/),
			p_equipo: digest(token), p_mantener: true, p_recordar: false, p_destino: "", p_debil: false,
		}]);
		expect(servidor.auth.signInWithOtp).not.toHaveBeenCalled();
		expect(aprobarMock).toHaveBeenCalledExactlyOnceWith(servidor, "user-1");
		expect(commit).toHaveBeenCalledExactlyOnceWith(true);
		expect(set.mock.calls.some(([name]) => name === "remata-login-equipo")).toBe(false);
	});

	it.each(["password", "send", "decision", "approval"])("does not write browser auth on %s failure", async (tipo) => {
		const { admin, servidor, commit, set } = preparar();
		if (tipo === "password") servidor.errorSignIn = { message: "Invalid login credentials", code: "invalid_credentials" };
		if (tipo === "send") {
			admin.decision = "sms";
			servidor.errorOtp = { message: "provider down" };
		}
		if (tipo === "decision") admin.decision = "rechazado";
		if (tipo === "approval") aprobarMock.mockResolvedValue(false);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario({ recordar: "on" }));
		expect(estado).toEqual({
			status: "error", nextStepHref: null, usuario: "diego_scz",
			message: tipo === "password" ? INCORRECTOS
				: "No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato.",
		});
		expect(admin.fallos).toBe(tipo === "password" ? 1 : 0);
		expect(servidor.auth.signInWithOtp).toHaveBeenCalledTimes(tipo === "send" ? 1 : 0);
		expect(commit).not.toHaveBeenCalled();
		expect(set.mock.calls.every(([, value]) => value === "")).toBe(true);
		expect(servidor.columnasPerfil).toEqual([]);
	});
});

describe("iniciarSesion lockout (S3)", () => {
	it("answers a blocked username with the lockout message without looking up the phone or signing in", async () => {
		const { admin, servidor } = preparar();
		admin.bloqueadoHasta = "2026-12-06T12:15:00Z";

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva]);
		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: BLOQUEADO,
			nextStepHref: null,
			usuario: "diego_scz",
		});
	});

	it("answers a blocked invalid-format username with the same lockout message", async () => {
		const { admin, servidor } = preparar();
		admin.bloqueadoHasta = "2026-12-06T12:15:00Z";

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ usuario: "A B" }),
		);

		expect(admin.llamadasRpc).toEqual([["reservar_intento_login", { p_nombre_usuario: "a b" }]]);
		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado.message).toBe(BLOQUEADO);
	});

	it("blocks after 5 wrong passwords, even when the 6th is right", async () => {
		const { admin, servidor } = preparar();
		admin.simularBloqueo = true;
		servidor.errorSignIn = { message: "Invalid login credentials", code: "invalid_credentials" };

		const mensajes: (string | null)[] = [];
		for (let intento = 0; intento < 5; intento += 1) {
			const estado = await iniciarSesion(
				initialIniciarSesionActionState,
				formulario({ password: "Otra#2026x" }),
			);
			mensajes.push(estado.message);
		}
		expect(mensajes).toEqual(Array(5).fill(INCORRECTOS));
		expect(admin.fallos).toBe(5);

		servidor.errorSignIn = null;
		const bloqueado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(bloqueado.message).toBe(BLOQUEADO);
		expect(servidor.llamadasSignIn).toHaveLength(5);
		expect(admin.fallos).toBe(5);
	});

	it("blocks an unknown username after 5 attempts the same way", async () => {
		const { admin } = preparar();
		admin.simularBloqueo = true;
		admin.telefono = null;

		for (let intento = 0; intento < 5; intento += 1) {
			await iniciarSesion(initialIniciarSesionActionState, formulario());
		}
		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(estado.message).toBe(BLOQUEADO);
	});

	it("fails open and logs when the reservation errors", async () => {
		const { admin, servidor } = preparar();
		admin.errorReserva = { message: "boom" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLimpiar, rpcDesafio]);
		expect(servidor.llamadasSignIn).toHaveLength(1);
		expect(estado.status).toBe("success");
		expect(estado.nextStepHref).toBe("/subastas");
		expect(consola).toHaveBeenCalled();
		consola.mockRestore();
	});

	it.each([null, "x", { bloqueado: "si" }, [true]])(
		"fails open and logs when the reservation answers something unexpected (%j)",
		async (respuesta) => {
			const { admin, servidor } = preparar();
			admin.respuestaReserva = respuesta;
			const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

			const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

			expect(servidor.llamadasSignIn).toHaveLength(1);
			expect(estado.status).toBe("success");
			expect(consola).toHaveBeenCalled();
			consola.mockRestore();
		},
	);

	it("keeps the generic message for an invalid input when the reservation errors", async () => {
		const { admin, servidor } = preparar();
		admin.errorReserva = { message: "boom" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ usuario: "a b" }),
		);

		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado.message).toBe(INCORRECTOS);
		expect(consola).toHaveBeenCalled();
		consola.mockRestore();
	});

	it("reserves with the normalized username capped at 64 characters", async () => {
		const { admin, servidor } = preparar();

		const estado = await iniciarSesion(
			initialIniciarSesionActionState,
			formulario({ usuario: `${"A".repeat(70)} ` }),
		);

		expect(admin.llamadasRpc).toEqual([
			["reservar_intento_login", { p_nombre_usuario: "a".repeat(64) }],
		]);
		expect(servidor.llamadasSignIn).toEqual([]);
		expect(estado.message).toBe(INCORRECTOS);
	});

	it("reserves every attempt before the password is tried, so parallel requests cannot exceed 5", async () => {
		const { admin, servidor } = preparar();
		admin.simularBloqueo = true;
		servidor.errorSignIn = { message: "Invalid login credentials", code: "invalid_credentials" };

		const estados = await Promise.all(
			Array.from({ length: 8 }, () =>
				iniciarSesion(initialIniciarSesionActionState, formulario({ password: "Otra#2026x" })),
			),
		);

		expect(servidor.llamadasSignIn).toHaveLength(5);
		expect(estados.filter((estado) => estado.message === BLOQUEADO)).toHaveLength(3);
		expect(estados.filter((estado) => estado.message === INCORRECTOS)).toHaveLength(5);
	});

	it("still signs in and logs when clearing the failures errors", async () => {
		const { admin } = preparar();
		admin.errorLimpiar = { message: "boom" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(estado.status).toBe("success");
		expect(consola).toHaveBeenCalled();
		consola.mockRestore();
	});

	it("releases only this reservation when the password matched but the phone is not confirmed", async () => {
		const { admin, servidor } = preparar();
		servidor.errorSignIn = { message: "Phone not confirmed", code: "phone_not_confirmed" };

		await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLiberar(1)]);
	});

	it("keeps earlier failures of the same username when an unconfirmed-phone login releases its reservation", async () => {
		const { admin, servidor } = preparar();
		admin.reservas = [1, 2, 3];
		admin.siguienteId = 4;
		servidor.errorSignIn = { message: "Phone not confirmed", code: "phone_not_confirmed" };

		await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLiberar(4)]);
		expect(admin.reservas).toEqual([1, 2, 3]);
	});

	it("does not wipe concurrent wrong-password failures when an unconfirmed-phone login runs in parallel", async () => {
		const { admin, servidor } = preparar();
		servidor.errorPorPassword = {
			"Otra#2026x": { message: "Invalid login credentials", code: "invalid_credentials" },
			"Remata#2026": { message: "Phone not confirmed", code: "phone_not_confirmed" },
		};

		const estados = await Promise.all([
			iniciarSesion(initialIniciarSesionActionState, formulario({ password: "Otra#2026x" })),
			iniciarSesion(initialIniciarSesionActionState, formulario()),
			iniciarSesion(initialIniciarSesionActionState, formulario({ password: "Otra#2026x" })),
			iniciarSesion(initialIniciarSesionActionState, formulario({ password: "Otra#2026x" })),
		]);

		expect(estados.map((estado) => estado.message)).toEqual([
			INCORRECTOS,
			"Tu celular todavía no está verificado. Te enviamos un código al +591 72222299.",
			INCORRECTOS,
			INCORRECTOS,
		]);
		expect(admin.llamadasRpc.filter(([fn]) => fn === "limpiar_intentos_login")).toEqual([]);
		expect(admin.llamadasRpc.filter(([fn]) => fn === "liberar_intento_login")).toEqual([
			rpcLiberar(2),
		]);
		expect(admin.reservas).toEqual([1, 3, 4]);
	});

	it("keeps the reservation of a wrong password (it counts)", async () => {
		const { admin, servidor } = preparar();
		servidor.errorSignIn = { message: "Invalid login credentials", code: "invalid_credentials" };

		await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono]);
		expect(admin.reservas).toEqual([1]);
	});

	it("keeps the reservation of an unknown username (it counts)", async () => {
		const { admin } = preparar();
		admin.telefono = null;

		await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.reservas).toEqual([1]);
	});

	it("clears every attempt of the username after a successful login", async () => {
		const { admin } = preparar();
		admin.reservas = [1, 2];
		admin.siguienteId = 3;

		await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLimpiar, rpcDesafio]);
		expect(admin.reservas).toEqual([]);
	});

	it("releases this reservation when the sign-in returns no user", async () => {
		const { admin, servidor } = preparar();
		servidor.sinUsuario = true;

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLiberar(1)]);
		expect(estado.message).toBe(
			"No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato.",
		);
	});

	it("skips the release when the reservation failed open (no id)", async () => {
		const { admin, servidor } = preparar();
		admin.errorReserva = { message: "boom" };
		servidor.errorSignIn = { message: "Phone not confirmed", code: "phone_not_confirmed" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono]);
		expect(estado.status).toBe("success");
		consola.mockRestore();
	});

	it.each([{ bloqueado: false }, { bloqueado: false, id: "7" }])(
		"skips the release when the reservation answers without a usable id (%j)",
		async (respuesta) => {
			const { admin, servidor } = preparar();
			admin.respuestaReserva = respuesta;
			servidor.errorSignIn = { message: "boom", code: "unexpected_failure", status: 500 };
			const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

			await iniciarSesion(initialIniciarSesionActionState, formulario());

			expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono]);
			consola.mockRestore();
		},
	);

	it.each([
		{ code: "over_request_rate_limit", status: 429 },
		{ code: "user_banned", status: 400 },
	])("keeps the reservation counted for a non-server rejection ($code)", async ({ code, status }) => {
		const { admin, servidor } = preparar();
		servidor.errorSignIn = { message: "rechazado", code, status };

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono]);
		expect(estado.message).toBe(
			"No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato.",
		);
	});

	it("releases the reservation on a network failure (status 0)", async () => {
		const { admin, servidor } = preparar();
		servidor.errorSignIn = { message: "fetch failed", code: "unknown", status: 0 };
		await iniciarSesion(initialIniciarSesionActionState, formulario());
		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLiberar(1)]);
	});

	it("still answers a temporary failure and logs when releasing the reservation errors", async () => {
		const { admin, servidor } = preparar();
		admin.errorLiberar = { message: "boom" };
		servidor.errorSignIn = { message: "boom", code: "unexpected_failure", status: 500 };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(admin.llamadasRpc).toEqual([rpcReserva, rpcTelefono, rpcLiberar(1)]);
		expect(estado.message).toBe(
			"No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato.",
		);
		expect(consola).toHaveBeenCalled();
		consola.mockRestore();
	});

	it("still goes to verification and logs when releasing the reservation errors", async () => {
		const { admin, servidor } = preparar();
		admin.errorLiberar = { message: "boom" };
		servidor.errorSignIn = { message: "Phone not confirmed", code: "phone_not_confirmed" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await iniciarSesion(initialIniciarSesionActionState, formulario());

		expect(estado.status).toBe("success");
		expect(estado.nextStepHref).toBe("/auth/verificar?phone=72222299&modo=registro");
		expect(consola).toHaveBeenCalled();
		consola.mockRestore();
	});
});
