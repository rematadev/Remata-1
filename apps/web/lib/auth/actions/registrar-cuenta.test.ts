import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, filtradaMock, commit } = vi.hoisted(() => ({
	createClientMock: vi.fn(), commit: vi.fn(),
	filtradaMock: vi.fn(),
}));

vi.mock("@/lib/supabase/pending", () => ({
	createPendingSupabaseClient: async () => {
		const client = await createClientMock();
		return client ? { client, commit } : null;
	},
}));

// Keep the real message; only the HIBP request is replaced.
vi.mock("@/lib/auth/contrasena-filtrada", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/auth/contrasena-filtrada")>()),
	contrasenaFiltrada: filtradaMock,
}));

const FILTRADA = "Esa contraseña apareció en filtraciones de datos. Elegí otra.";

import { registrarCuenta } from "./registrar-cuenta";
import { initialRegistroActionState } from "./registrar-cuenta-state";

type ErrorAuth = { message: string; code?: string; status?: number };

class ClienteFalso {
	llamadasRpc: unknown[][] = [];
	llamadasSignUp: unknown[] = [];
	disponible: boolean | null = true;
	errorRpc: { message: string } | null = null;
	errorSignUp: ErrorAuth | null = null;
	sesion: { access_token: string } | null = null;

	auth = {
		signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
		signUp: (args: unknown) => {
			this.llamadasSignUp.push(args);
			return Promise.resolve({
				data: { user: this.errorSignUp ? null : { id: "nuevo-1" }, session: this.sesion },
				error: this.errorSignUp,
			});
		},
	};

	rpc(fn: string, args: object) {
		this.llamadasRpc.push([fn, args]);
		return Promise.resolve({
			data: this.errorRpc ? null : this.disponible,
			error: this.errorRpc,
		});
	}
}

function formulario(campos: Partial<Record<string, string>> = {}): FormData {
	const datos = new FormData();
	const valores: Record<string, string> = {
		nombreUsuario: "Diego_Scz",
		phone: "72222299",
		password: "Remata#2026",
		confirmarPassword: "Remata#2026",
		...campos,
	} as Record<string, string>;
	for (const [clave, valor] of Object.entries(valores)) {
		datos.set(clave, valor);
	}
	return datos;
}

beforeEach(() => {
	filtradaMock.mockResolvedValue(false);
});

afterEach(() => {
	createClientMock.mockReset();
	filtradaMock.mockReset();
});

describe("registrarCuenta", () => {
	it("checks availability, signs up with phone + password + username metadata and goes to verification", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(cliente.llamadasRpc).toEqual([
			["nombre_usuario_disponible", { p_nombre_usuario: "diego_scz" }],
		]);
		expect(cliente.llamadasSignUp).toEqual([
			{
				phone: "+59172222299",
				password: "Remata#2026",
				options: { data: { nombre_usuario: "diego_scz" } },
			},
		]);
		expect(estado).toEqual({
			status: "success",
			message: "Te enviamos un código al +591 72222299 para verificar tu celular.",
			fieldErrors: {},
			nextStepHref: "/auth/verificar?phone=72222299&modo=registro",
			values: { nombreUsuario: "diego_scz", phone: "72222299" },
		});
	});

	it("keeps an allowed redirect target in the verification link", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

		const datos = formulario();
		datos.set("redirect", "/publicar");
		const estado = await registrarCuenta(initialRegistroActionState, datos);

		expect(estado.nextStepHref).toBe(
			"/auth/verificar?phone=72222299&modo=registro&redirect=%2Fpublicar",
		);
	});

	it("never calls signUp when validation fails", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

		const estado = await registrarCuenta(
			initialRegistroActionState,
			formulario({ nombreUsuario: "a b", password: "corta", confirmarPassword: "otra" }),
		);

		expect(cliente.llamadasSignUp).toEqual([]);
		expect(cliente.llamadasRpc).toEqual([]);
		expect(estado.status).toBe("error");
		expect(estado.message).toBe("Revisá los datos marcados.");
		expect(estado.fieldErrors).toEqual({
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
		});
		expect(estado.nextStepHref).toBeNull();
	});

	it("maps a Supabase weak_password to the generic requirements message", async () => {
		const cliente = new ClienteFalso();
		cliente.errorSignUp = { message: "weak", code: "weak_password", status: 422 };
		createClientMock.mockResolvedValue(cliente);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: { password: ["La contraseña no cumple los requisitos de seguridad."] },
			nextStepHref: null,
			values: { nombreUsuario: "diego_scz", phone: "72222299" },
		});
	});

	it("rejects a taken username without calling signUp", async () => {
		const cliente = new ClienteFalso();
		cliente.disponible = false;
		createClientMock.mockResolvedValue(cliente);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(cliente.llamadasSignUp).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: { nombreUsuario: ["Ese usuario ya está en uso."] },
			nextStepHref: null,
			values: { nombreUsuario: "diego_scz", phone: "72222299" },
		});
	});

	it("does not call signUp when the availability check fails", async () => {
		const cliente = new ClienteFalso();
		cliente.errorRpc = { message: "boom" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(cliente.llamadasSignUp).toEqual([]);
		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"No pudimos revisar el usuario en este momento. Intentá de nuevo.",
		);
		expect(estado.fieldErrors).toEqual({});
	});

	it.each([
		{ message: "User already registered", code: "user_already_exists", status: 422 },
		{ message: "Phone number already registered", code: "phone_exists", status: 422 },
	])("maps an already registered phone ($code) without revealing more", async (error) => {
		const cliente = new ClienteFalso();
		cliente.errorSignUp = error;
		createClientMock.mockResolvedValue(cliente);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(estado).toEqual({
			status: "error",
			message: "Ese celular ya tiene una cuenta. Ingresá con tu usuario.",
			fieldErrors: {
				phone: ["Ese celular ya tiene una cuenta. Ingresá con tu usuario."],
			},
			nextStepHref: null,
			values: { nombreUsuario: "diego_scz", phone: "72222299" },
		});
	});

	it("maps an SMS rate limit", async () => {
		const cliente = new ClienteFalso();
		cliente.errorSignUp = {
			message: "For security purposes, you can only request this after 5 seconds.",
			code: "over_sms_send_rate_limit",
			status: 429,
		};
		createClientMock.mockResolvedValue(cliente);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"Pediste muchos códigos seguidos. Esperá un momento e intentá de nuevo.",
		);
		expect(estado.nextStepHref).toBeNull();
	});

	it("maps any other signUp error to a generic message", async () => {
		const cliente = new ClienteFalso();
		cliente.errorSignUp = {
			message: "Error sending confirmation OTP to provider",
			code: "sms_send_failed",
			status: 422,
		};
		createClientMock.mockResolvedValue(cliente);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"No pudimos crear tu cuenta en este momento. Intentá de nuevo en un rato.",
		);
		expect(estado.fieldErrors).toEqual({});
		expect(estado.nextStepHref).toBeNull();
	});

	it("requires an explicit SMS without publishing the signup session if confirmations are off", async () => {
		const cliente = new ClienteFalso();
		cliente.sesion = { access_token: "t" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(estado.status).toBe("success");
		expect(estado.nextStepHref).toBe("/auth/verificar?phone=72222299&modo=registro");
		expect(commit).not.toHaveBeenCalled();
		expect(cliente.auth.signInWithOtp).toHaveBeenCalledWith({ phone: "+59172222299", options: { shouldCreateUser: false } });
	});

	it("rejects a leaked password with a field error and never calls Supabase", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);
		filtradaMock.mockResolvedValue(true);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(filtradaMock).toHaveBeenCalledWith("Remata#2026");
		expect(createClientMock).not.toHaveBeenCalled();
		expect(cliente.llamadasRpc).toEqual([]);
		expect(cliente.llamadasSignUp).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Revisá los datos marcados.",
			fieldErrors: { password: [FILTRADA] },
			nextStepHref: null,
			values: { nombreUsuario: "diego_scz", phone: "72222299" },
		});
	});

	it.each([
		["the check is unavailable (fail-open)", null],
		["the password is not leaked", false],
	])("signs up when %s", async (_caso, resultado) => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);
		filtradaMock.mockResolvedValue(resultado);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(cliente.llamadasSignUp).toHaveLength(1);
		expect(estado.status).toBe("success");
	});

	it("does not check leaks when validation fails", async () => {
		createClientMock.mockResolvedValue(new ClienteFalso());

		await registrarCuenta(
			initialRegistroActionState,
			formulario({ password: "corta", confirmarPassword: "corta" }),
		);

		expect(filtradaMock).not.toHaveBeenCalled();
	});

	it("reports a missing Supabase connection without signing up", async () => {
		createClientMock.mockResolvedValue(null);

		const estado = await registrarCuenta(initialRegistroActionState, formulario());

		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"Este entorno todavía no tiene Supabase conectado para crear cuentas.",
		);
	});
});
