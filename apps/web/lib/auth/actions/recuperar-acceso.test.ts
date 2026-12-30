import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createServerMock, createAdminMock, filtradaMock, recuperar, publicar } = vi.hoisted(() => ({
	createServerMock: vi.fn(),
	createAdminMock: vi.fn(),
	filtradaMock: vi.fn(), recuperar: vi.fn(), publicar: vi.fn(),
}));

vi.mock("@/lib/supabase/recovery", () => ({
	createRecoveryClient: recuperar, publicarRecuperacion: publicar,
}));

// Keep the real message; only the HIBP request is replaced.
vi.mock("@/lib/auth/contrasena-filtrada", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/auth/contrasena-filtrada")>()),
	contrasenaFiltrada: filtradaMock,
}));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createServerMock,
}));

vi.mock("@/lib/supabase/admin", () => ({
	createAdminSupabaseClient: createAdminMock,
}));

import { establecerNuevaContrasena } from "./establecer-nueva-contrasena";
import { solicitarRecuperacion } from "./solicitar-recuperacion";
import { verificarCodigoRecuperacion } from "./verificar-codigo-recuperacion";
import {
	initialNuevaContrasenaActionState,
	initialSolicitarRecuperacionActionState,
	initialVerificarCodigoRecuperacionActionState,
} from "./recuperar-acceso-state";

type ErrorAuth = { message: string; code?: string; status?: number };

const ENVIADO = "Si el usuario existe, te enviamos un código al celular registrado.";
const CODIGO_INVALIDO = "El código no es válido o venció. Pedí uno nuevo.";
const TELEFONO = "59173333333";
const CODIGO_NUEVO = "Por seguridad, pedí un código nuevo para cambiar tu contraseña.";
const FILTRADA = "Esa contraseña apareció en filtraciones de datos. Elegí otra.";

function tokenConAmr(amr: { method: string; timestamp: number }[]) {
	const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString("base64url");
	return `${parte({ alg: "HS256" })}.${parte({ sub: "user-1", amr })}.firma`;
}

function ahoraSegundos() {
	return Math.floor(Date.now() / 1000);
}

class AdminFalso {
	llamadasRpc: unknown[][] = [];
	habilitada = true;
	telefono: string | null = TELEFONO;
	errorRpc: { message: string } | null = null;

	rpc(fn: string, args: object) {
		this.llamadasRpc.push([fn, args]);
		if (fn === "cuenta_habilitada_recuperacion") return Promise.resolve({ data: this.habilitada, error: null });
		return Promise.resolve({
			data: this.errorRpc ? null : this.telefono,
			error: this.errorRpc,
		});
	}
}

class ServidorFalso {
	cuenta = { data: true, error: null as { message: string } | null };
	rpc(fn: string) {
		if (fn !== "mi_cuenta_remata_habilitada") throw new Error(fn);
		return Promise.resolve(this.cuenta);
	}

	llamadasOtp: unknown[] = [];
	llamadasVerify: unknown[] = [];
	llamadasUpdate: unknown[] = [];
	errorOtp: ErrorAuth | null = null;
	errorVerify: ErrorAuth | null = null;
	errorUpdate: ErrorAuth | null = null;
	usuario: { id: string } | null = { id: "user-1" };
	accessToken = tokenConAmr([{ method: "otp", timestamp: ahoraSegundos() - 10 }]);
	auth = {
    signOut: vi.fn().mockResolvedValue({error:null}),
		signInWithOtp: (args: unknown) => {
			this.llamadasOtp.push(args);
			return Promise.resolve({ data: {}, error: this.errorOtp });
		},
		verifyOtp: (args: unknown) => {
			this.llamadasVerify.push(args);
			return Promise.resolve({
				data: this.errorVerify
					? { user: null, session: null }
					: { user: { id: "user-1" }, session: { access_token: "t" } },
				error: this.errorVerify,
			});
		},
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
			this.llamadasUpdate.push(args);
			return Promise.resolve({
				data: { user: this.errorUpdate ? null : { id: "user-1" } },
				error: this.errorUpdate,
			});
		},
	};
}

function formulario(campos: Record<string, string>): FormData {
	const datos = new FormData();
	for (const [clave, valor] of Object.entries(campos)) {
		datos.set(clave, valor);
	}
	return datos;
}

function preparar() {
	const admin = new AdminFalso();
	const servidor = new ServidorFalso();
	createAdminMock.mockReturnValue(admin);
	createServerMock.mockResolvedValue(servidor);
	recuperar.mockResolvedValue(servidor);
	publicar.mockResolvedValue(true);
	return { admin, servidor };
}

function sinTelefono(valor: unknown) {
	const texto = JSON.stringify(valor);
	expect(texto).not.toContain("73333333");
}

beforeEach(() => {
	filtradaMock.mockResolvedValue(false);
});

afterEach(() => {
	createServerMock.mockReset();
	recuperar.mockReset();
	publicar.mockReset();
	createAdminMock.mockReset();
	filtradaMock.mockReset();
});

describe("solicitarRecuperacion", () => {
	it("sends the SMS code to the resolved phone without creating users", async () => {
		const { admin, servidor } = preparar();

		const estado = await solicitarRecuperacion(
			initialSolicitarRecuperacionActionState,
			formulario({ usuario: " Diego_Scz " }),
		);

		expect(admin.llamadasRpc).toEqual([
			["telefono_de_usuario", { p_nombre_usuario: "diego_scz" }],
		]);
		expect(servidor.llamadasOtp).toEqual([
			{ phone: "+59173333333", options: { shouldCreateUser: false } },
		]);
		expect(estado).toEqual({
			status: "success",
			message: ENVIADO,
			nextStepHref: "/auth/recuperar/codigo?usuario=diego_scz",
			usuario: "diego_scz",
		});
		sinTelefono(estado);
	});

	it("answers an unknown username exactly like an existing one and never sends a code", async () => {
		const existente = preparar();
		const conCuenta = await solicitarRecuperacion(
			initialSolicitarRecuperacionActionState,
			formulario({ usuario: "diego_scz" }),
		);
		expect(existente.servidor.llamadasOtp).toHaveLength(1);

		const { admin, servidor } = preparar();
		admin.telefono = null;
		const sinCuenta = await solicitarRecuperacion(
			initialSolicitarRecuperacionActionState,
			formulario({ usuario: "diego_scz" }),
		);

		expect(servidor.llamadasOtp).toEqual([]);
		expect(sinCuenta).toEqual(conCuenta);
	});

	it.each(["a b", "ab", "nombre-con-guion", "x".repeat(21)])(
		"answers the invalid-format username %j with the same response and no lookups",
		async (usuario) => {
			const { admin, servidor } = preparar();

			const estado = await solicitarRecuperacion(
				initialSolicitarRecuperacionActionState,
				formulario({ usuario }),
			);

			const normalizado = usuario.trim().toLowerCase();
			expect(admin.llamadasRpc).toEqual([]);
			expect(servidor.llamadasOtp).toEqual([]);
			expect(estado).toEqual({
				status: "success",
				message: ENVIADO,
				nextStepHref: `/auth/recuperar/codigo?${new URLSearchParams({ usuario: normalizado }).toString()}`,
				usuario: normalizado,
			});
		},
	);

	it("keeps the same response when sending the SMS fails", async () => {
		const { servidor } = preparar();
		servidor.errorOtp = { message: "rate", code: "over_sms_send_rate_limit", status: 429 };

		const estado = await solicitarRecuperacion(
			initialSolicitarRecuperacionActionState,
			formulario({ usuario: "diego_scz" }),
		);

		expect(estado.status).toBe("success");
		expect(estado.message).toBe(ENVIADO);
	});

	it("carries an allowed redirect and drops a disallowed one", async () => {
		preparar();
		const permitido = await solicitarRecuperacion(
			initialSolicitarRecuperacionActionState,
			formulario({ usuario: "diego_scz", redirect: "/publicar" }),
		);
		expect(permitido.nextStepHref).toBe(
			"/auth/recuperar/codigo?usuario=diego_scz&redirect=%2Fpublicar",
		);

		preparar();
		const externo = await solicitarRecuperacion(
			initialSolicitarRecuperacionActionState,
			formulario({ usuario: "diego_scz", redirect: "https://evil.example" }),
		);
		expect(externo.nextStepHref).toBe("/auth/recuperar/codigo?usuario=diego_scz");
	});

	it("asks for the username when the field is empty", async () => {
		const { admin } = preparar();

		const estado = await solicitarRecuperacion(
			initialSolicitarRecuperacionActionState,
			formulario({ usuario: "  " }),
		);

		expect(admin.llamadasRpc).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Ingresá tu usuario.",
			nextStepHref: null,
			usuario: "",
		});
	});

	it("reports a failed lookup as a temporary failure without sending", async () => {
		const { admin, servidor } = preparar();
		admin.errorRpc = { message: "boom" };

		const estado = await solicitarRecuperacion(
			initialSolicitarRecuperacionActionState,
			formulario({ usuario: "diego_scz" }),
		);

		expect(servidor.llamadasOtp).toEqual([]);
		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"No pudimos enviar el código en este momento. Intentá de nuevo en un rato.",
		);
	});

	it("reports a missing admin client", async () => {
		const { servidor } = preparar();
		createAdminMock.mockReturnValue(null);

		const estado = await solicitarRecuperacion(
			initialSolicitarRecuperacionActionState,
			formulario({ usuario: "diego_scz" }),
		);

		expect(servidor.llamadasOtp).toEqual([]);
		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"La recuperación de contraseña no está disponible en este entorno.",
		);
	});
});

describe("verificarCodigoRecuperacion", () => {
  it('ends the OTP session if suspension occurs during recovery', async () => {
    const {servidor, admin} = preparar();
    servidor.cuenta.data=false;
    admin.habilitada=false;
    const estado = await verificarCodigoRecuperacion(initialVerificarCodigoRecuperacionActionState,formulario({usuario:'Diego_Scz',code:'123456'}));
    expect(estado).toEqual({status:'error',message:'Tu cuenta está suspendida.',fieldErrors:{},nextStepHref:null});
    expect(servidor.auth.signOut).toHaveBeenCalledWith({scope:'local'});
  });
	it("resolves the phone on the server, verifies the code and goes to nueva-contrasena", async () => {
		const { admin, servidor } = preparar();

		const estado = await verificarCodigoRecuperacion(
			initialVerificarCodigoRecuperacionActionState,
			formulario({ usuario: "Diego_Scz", code: " 123456 ", redirect: "/publicar" }),
		);

		expect(admin.llamadasRpc).toEqual([
			["telefono_de_usuario", { p_nombre_usuario: "diego_scz" }],
			["cuenta_habilitada_recuperacion", { p_usuario_id: "user-1" }],
		]);
		expect(createServerMock).not.toHaveBeenCalled();
		expect(publicar).not.toHaveBeenCalled();
		expect(servidor.llamadasVerify).toEqual([
			{ phone: "+59173333333", token: "123456", type: "sms" },
		]);
		expect(estado).toEqual({
			status: "success",
			message: "Código confirmado. Elegí tu contraseña nueva.",
			fieldErrors: {},
			nextStepHref: "/auth/nueva-contrasena?redirect=%2Fpublicar",
		});
		sinTelefono(estado);
	});

	it("ignores any phone sent by the client", async () => {
		const { servidor } = preparar();

		await verificarCodigoRecuperacion(
			initialVerificarCodigoRecuperacionActionState,
			formulario({ usuario: "diego_scz", code: "123456", phone: "71111111" }),
		);

		expect(servidor.llamadasVerify).toEqual([
			{ phone: "+59173333333", token: "123456", type: "sms" },
		]);
	});

	it("answers a wrong or expired code with the generic message", async () => {
		const { servidor } = preparar();
		servidor.errorVerify = { message: "Token has expired or is invalid", code: "otp_expired" };

		const estado = await verificarCodigoRecuperacion(
			initialVerificarCodigoRecuperacionActionState,
			formulario({ usuario: "diego_scz", code: "654321" }),
		);

		expect(estado).toEqual({
			status: "error",
			message: CODIGO_INVALIDO,
			fieldErrors: {},
			nextStepHref: null,
		});
	});

	it.each(["otro_usuario", "a b"])(
		"answers the unknown or invalid username %j with the same message and never verifies",
		async (usuario) => {
			const { admin, servidor } = preparar();
			admin.telefono = null;

			const estado = await verificarCodigoRecuperacion(
				initialVerificarCodigoRecuperacionActionState,
				formulario({ usuario, code: "123456" }),
			);

			expect(servidor.llamadasVerify).toEqual([]);
			expect(estado).toEqual({
				status: "error",
				message: CODIGO_INVALIDO,
				fieldErrors: {},
				nextStepHref: null,
			});
		},
	);

	it("rejects a code that is not 6 digits without lookups", async () => {
		const { admin, servidor } = preparar();

		const estado = await verificarCodigoRecuperacion(
			initialVerificarCodigoRecuperacionActionState,
			formulario({ usuario: "diego_scz", code: "12ab" }),
		);

		expect(admin.llamadasRpc).toEqual([]);
		expect(servidor.llamadasVerify).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Revisá el código.",
			fieldErrors: { code: ["El código debe tener 6 dígitos."] },
			nextStepHref: null,
		});
	});

	it("reports a failed lookup as a temporary failure", async () => {
		const { admin, servidor } = preparar();
		admin.errorRpc = { message: "boom" };

		const estado = await verificarCodigoRecuperacion(
			initialVerificarCodigoRecuperacionActionState,
			formulario({ usuario: "diego_scz", code: "123456" }),
		);

		expect(servidor.llamadasVerify).toEqual([]);
		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"No pudimos revisar el código en este momento. Intentá de nuevo en un rato.",
		);
	});
});

describe("establecerNuevaContrasena", () => {
	it("updates the password and goes to the allowed redirect", async () => {
		const { admin, servidor } = preparar();

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({
				password: "Nueva#Clave1",
				confirmarPassword: "Nueva#Clave1",
				redirect: "/publicar",
			}),
		);

		expect(servidor.llamadasUpdate).toEqual([{ password: "Nueva#Clave1" }]);
		expect(publicar).toHaveBeenCalledWith(servidor, "user-1");
		expect(admin.llamadasRpc).toEqual([["marcar_contrasena_actualizada", { p_usuario_id: "user-1" }]]);
		expect(estado).toEqual({
			status: "success",
			message: "Listo, actualizamos tu contraseña.",
			fieldErrors: {},
			nextStepHref: "/publicar",
		});
	});

	it("keeps the password change and sends the user to login when session publication fails", async () => {
		const { admin, servidor } = preparar();
		publicar.mockImplementationOnce(async () => {
			expect(servidor.llamadasUpdate).toEqual([{ password: "Nueva#Clave1" }]);
			expect(admin.llamadasRpc).toEqual([["marcar_contrasena_actualizada", { p_usuario_id: "user-1" }]]);
			return false;
		});

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1", redirect: "/publicar" }),
		);

		expect(publicar).toHaveBeenCalledExactlyOnceWith(servidor, "user-1");
		expect(estado).toEqual({
			status: "success",
			message: "Actualizamos tu contraseña. Volvé a ingresar.",
			fieldErrors: {},
			nextStepHref: "/auth",
		});
	});

	it("goes to /subastas without a redirect or with a disallowed one", async () => {
		preparar();
		const sinRedirect = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1" }),
		);
		expect(sinRedirect.nextStepHref).toBe("/subastas");

		preparar();
		const externo = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({
				password: "Nueva#Clave1",
				confirmarPassword: "Nueva#Clave1",
				redirect: "//evil.example",
			}),
		);
		expect(externo.nextStepHref).toBe("/subastas");
	});

	it.each([
		{
			campos: { password: "corta", confirmarPassword: "corta" },
			fieldErrors: {
				password: [
					"La contraseña necesita al menos 8 caracteres.",
					"Agregá al menos una letra mayúscula.",
					"Agregá al menos un número.",
					"Agregá al menos un símbolo (por ejemplo # ! @ -).",
				],
			},
		},
		{
			campos: { password: `Ab1#${"x".repeat(69)}`, confirmarPassword: `Ab1#${"x".repeat(69)}` },
			fieldErrors: { password: ["La contraseña es demasiado larga."] },
		},
		{
			campos: { password: "Nueva#Clave1", confirmarPassword: "" },
			fieldErrors: { confirmarPassword: ["Confirmá tu contraseña."] },
		},
		{
			campos: { password: "Nueva#Clave1", confirmarPassword: "Otra#Clave1" },
			fieldErrors: { confirmarPassword: ["Las contraseñas no coinciden."] },
		},
	])("validates like registro ($fieldErrors)", async ({ campos, fieldErrors }) => {
		const { servidor } = preparar();

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario(campos),
		);

		expect(servidor.llamadasUpdate).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors,
			nextStepHref: null,
		});
	});

	it("maps same_password to its Spanish message", async () => {
		const { servidor } = preparar();
		servidor.errorUpdate = {
			message: "New password should be different from the old password.",
			code: "same_password",
			status: 422,
		};

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Misma#Clave1", confirmarPassword: "Misma#Clave1" }),
		);

		expect(estado).toEqual({
			status: "error",
			message: "La contraseña nueva tiene que ser distinta a la anterior.",
			fieldErrors: { password: ["La contraseña nueva tiene que ser distinta a la anterior."] },
			nextStepHref: null,
		});
	});

	it("still succeeds when clearing the forced-change flag fails (logged)", async () => {
		const { admin } = preparar();
		admin.errorRpc = { message: "boom" };
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1" }),
		);

		expect(estado.status).toBe("success");
		expect(consola).toHaveBeenCalled();
		consola.mockRestore();
	});

	it("maps weak_password to the generic requirements message and other errors to a temporary failure", async () => {
		const debil = preparar();
		debil.servidor.errorUpdate = { message: "weak", code: "weak_password", status: 422 };
		const estadoDebil = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1" }),
		);
		expect(estadoDebil.fieldErrors).toEqual({
			password: ["La contraseña no cumple los requisitos de seguridad."],
		});
		expect(debil.admin.llamadasRpc).toEqual([]);

		const roto = preparar();
		roto.servidor.errorUpdate = { message: "boom", code: "unexpected_failure", status: 500 };
		const estadoRoto = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1" }),
		);
		expect(estadoRoto).toEqual({
			status: "error",
			message: "No pudimos cambiar tu contraseña en este momento. Intentá de nuevo en un rato.",
			fieldErrors: {},
			nextStepHref: null,
		});
	});

	it.each([
		["an SMS code older than 10 minutes", [{ method: "otp", timestamp: ahoraSegundos() - 11 * 60 }]],
		["a password-only session", [{ method: "password", timestamp: ahoraSegundos() - 10 }]],
	])("does not update the password with %s", async (_caso, amr) => {
		const { servidor } = preparar();
		servidor.accessToken = tokenConAmr(amr);

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1" }),
		);

		expect(servidor.llamadasUpdate).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: CODIGO_NUEVO,
			fieldErrors: {},
			nextStepHref: null,
		});
	});

	it("rejects a leaked password with a field error and never calls Supabase", async () => {
		const { admin, servidor } = preparar();
		filtradaMock.mockResolvedValue(true);

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1" }),
		);

		expect(filtradaMock).toHaveBeenCalledWith("Nueva#Clave1");
		expect(createServerMock).not.toHaveBeenCalled();
		expect(recuperar).not.toHaveBeenCalled();
		expect(servidor.llamadasUpdate).toEqual([]);
		expect(admin.llamadasRpc).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: { password: [FILTRADA] },
			nextStepHref: null,
		});
	});

	it.each([
		["the check is unavailable (fail-open)", null],
		["the password is not leaked", false],
	])("updates the password when %s", async (_caso, resultado) => {
		const { servidor } = preparar();
		filtradaMock.mockResolvedValue(resultado);

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1" }),
		);

		expect(servidor.llamadasUpdate).toEqual([{ password: "Nueva#Clave1" }]);
		expect(estado.status).toBe("success");
	});

	it("does not update the password with a malformed session token", async () => {
		const { servidor } = preparar();
		servidor.accessToken = "no-es-un-token";

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1" }),
		);

		expect(servidor.llamadasUpdate).toEqual([]);
		expect(estado.message).toBe(CODIGO_NUEVO);
	});

	it("does not update without a session and sends the user back to recovery", async () => {
		const { servidor } = preparar();
		servidor.usuario = null;

		const estado = await establecerNuevaContrasena(
			initialNuevaContrasenaActionState,
			formulario({ password: "Nueva#Clave1", confirmarPassword: "Nueva#Clave1" }),
		);

		expect(servidor.llamadasUpdate).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Tu sesión venció. Pedí un código nuevo para cambiar tu contraseña.",
			fieldErrors: {},
			nextStepHref: null,
		});
	});
});
