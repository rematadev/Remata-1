// @vitest-environment node
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { iniciarSesion } from "./iniciar-sesion";
import { initialIniciarSesionActionState } from "./iniciar-sesion-state";
import { verificarLoginSms } from "./verificar-login-sms";

const { cookiesMock, adminMock, pendienteMock, aprobarMock } = vi.hoisted(() => ({
	cookiesMock: vi.fn(), adminMock: vi.fn(), pendienteMock: vi.fn(), aprobarMock: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: cookiesMock }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: adminMock }));
vi.mock("@/lib/supabase/pending", () => ({ createPendingSupabaseClient: pendienteMock }));
vi.mock("@/lib/auth/aprobar-sesion-login", () => ({ aprobarSesionLogin: aprobarMock }));

const desafio = "b".repeat(42) + "A";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

function preparar({ recordar = false, mantener = false, debil = false, destino = "/publicar" } = {}) {
	const consultar = vi.fn().mockResolvedValue({ data: [{ usuario_id: "user-1", telefono: "59172222299" }] });
	const consumir = vi.fn().mockResolvedValue({ data: [{ recordar, mantener, debil, destino }] });
	const rpc = vi.fn((nombre, args) => {
		switch (nombre) {
			case "reservar_intento_login": return Promise.resolve({ data: { bloqueado: false, id: 1 } });
			case "limpiar_intentos_login": return Promise.resolve({ error: null });
			case "telefono_de_usuario": return Promise.resolve({ data: "59172222299" });
			case "iniciar_desafio_login": return Promise.resolve({ data: "sms" });
			case "consultar_desafio_login": return consultar(args);
			case "consumir_desafio_login": return consumir(args);
			case "marcar_contrasena_actualizada": return Promise.resolve({ error: null });
			default: throw new Error(`RPC inesperada: ${nombre}`);
		}
	});
	const get = vi.fn().mockReturnValue({ value: desafio });
	const set = vi.fn();
	const commit = vi.fn();
	const update = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }));
	const maybeSingle = vi.fn().mockResolvedValue({ data: { id: "user-1", debe_cambiar_contrasena: false } });
	const client = {
		auth: {
			signInWithPassword: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" }, session: {} } }),
			signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
			verifyOtp: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" }, session: { access_token: "secreto" } } }),
		},
		schema: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) }),
	};
	pendienteMock.mockResolvedValue({ client, commit });
	adminMock.mockReturnValue({ rpc, from: () => ({ update }) });
	cookiesMock.mockResolvedValue({ get, set });
	aprobarMock.mockResolvedValue(true);
	return { client, commit, get, set, rpc, consultar, consumir, maybeSingle, update };
}

function verificar(code = "123456") {
	const form = new FormData();
	form.set("code", code);
	// Only server-side challenge data may determine persistence, identity and redirect.
	form.set("mantener", "on");
	form.set("recordar", "on");
	form.set("redirect", "https://evil.example");
	form.set("phone", "59173333333");
	return verificarLoginSms(initialIniciarSesionActionState, form);
}

afterEach(() => vi.resetAllMocks());

describe("verificarLoginSms", () => {
	it.each([
		{ recordar: true, mantener: false },
		{ recordar: false, mantener: true },
	])("consumes the challenge, then approves and commits with saved preferences %j", async (opciones) => {
		const { client, commit, set, rpc, consumir, maybeSingle } = preparar(opciones);
		aprobarMock.mockImplementation(async () => {
			expect(consumir).toHaveBeenCalledTimes(1);
			expect(maybeSingle).not.toHaveBeenCalled();
			expect(commit).not.toHaveBeenCalled();
			return true;
		});
		expect(await verificar()).toEqual({
			status: "success", nextStepHref: "/publicar", message: "Listo, ingresaste.", usuario: "",
		});
		expect(rpc.mock.calls[0]).toEqual(["consultar_desafio_login", { p_desafio: digest(desafio) }]);
		expect(rpc.mock.calls[1]).toEqual(["consumir_desafio_login", {
			p_desafio: digest(desafio), p_usuario_id: "user-1", p_equipo: expect.stringMatching(/^[0-9a-f]{64}$/),
		}]);
		expect(client.auth.verifyOtp).toHaveBeenCalledExactlyOnceWith({
			phone: "+59172222299", token: "123456", type: "sms",
		});
		expect(aprobarMock).toHaveBeenCalledExactlyOnceWith(client, "user-1");
		expect(commit).toHaveBeenCalledExactlyOnceWith(opciones.mantener);
		expect(set).toHaveBeenCalledWith("remata-login-desafio", "", expect.objectContaining({ maxAge: 0 }));
		const equipo = set.mock.calls.find(([name]) => name === "remata-login-equipo");
		if (opciones.recordar) {
			expect(equipo).toEqual(["remata-login-equipo", expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), {
				httpOnly: true, secure: false, sameSite: "lax", path: "/", maxAge: 30 * 86400,
			}]);
			expect(equipo?.[1]).not.toBe(desafio);
			expect(rpc.mock.calls[1][1].p_equipo).toBe(digest(equipo?.[1]));
		} else {
			expect(equipo).toBeUndefined();
		}
	});

	it.each([
		["https://evil.example", "/auth/actualizar-contrasena"],
		["/mis-ordenes?tab=ganadas&pagina=2", "/auth/actualizar-contrasena?redirect=%2Fmis-ordenes%3Ftab%3Dganadas%26pagina%3D2"],
	])("preserves the weak password flag and only forwards an allowed stored redirect (%s)", async (destino, nextStepHref) => {
		const { update, commit } = preparar({ debil: true, destino });
		expect(await verificar()).toEqual({
			status: "success", nextStepHref,
			message: "Listo, ingresaste. Por seguridad, actualizá tu contraseña.", usuario: "",
		});
		expect(update).toHaveBeenCalledExactlyOnceWith({ debe_cambiar_contrasena: true });
		expect(commit).toHaveBeenCalledExactlyOnceWith(false);
	});

	it.each([true, false])("only announces deferral for a legacy login that requested remembering (%s)", async (recordar) => {
		const destino = "/mis-ordenes?tab=ganadas&pagina=2";
		const { commit, get, set, rpc, update } = preparar({ recordar: false, mantener: true, debil: true, destino });
		const datos = new FormData();
		for (const [campo, valor] of Object.entries({ usuario: "usuario_demo", password: "12345678", mantener: "on", redirect: destino })) {
			datos.set(campo, valor);
		}
		if (recordar) datos.set("recordar", "on");
		expect(await iniciarSesion(initialIniciarSesionActionState, datos)).toEqual({
			status: "success", usuario: "usuario_demo", message: "Te enviamos un código de verificación.",
			nextStepHref: "/auth/login-sms",
		});
		const cookie: string = set.mock.calls[0][1];
		const p_desafio = digest(cookie.split(".")[0]);
		expect(rpc).toHaveBeenCalledWith("iniciar_desafio_login", expect.objectContaining({
			p_desafio, p_recordar: recordar, p_debil: true, p_mantener: true, p_destino: destino,
		}));
		expect(commit).not.toHaveBeenCalled();
		get.mockReturnValue({ value: cookie });

		expect(await verificar()).toEqual({
			status: "success", usuario: "",
			nextStepHref: "/auth/actualizar-contrasena?redirect=%2Fmis-ordenes%3Ftab%3Dganadas%26pagina%3D2",
			...(recordar ? {
				equipoDiferido: true,
				message: "Este equipo todavía no quedó recordado. Después de actualizar tu contraseña, en tu próximo inicio de sesión volvé a marcar «Recordar este equipo por 30 días» y verificá el código SMS otra vez.",
			} : { message: "Listo, ingresaste. Por seguridad, actualizá tu contraseña." }),
		});
		expect(cookie).toMatch(recordar ? /^[A-Za-z0-9_-]{43}\.r$/ : /^[A-Za-z0-9_-]{43}$/);
		expect(rpc).toHaveBeenCalledWith("consultar_desafio_login", { p_desafio });
		expect(rpc).toHaveBeenCalledWith("consumir_desafio_login", expect.objectContaining({ p_desafio }));
		expect(update).toHaveBeenCalledExactlyOnceWith({ debe_cambiar_contrasena: true });
		expect(commit).toHaveBeenCalledExactlyOnceWith(true);
		expect(set.mock.calls.map(([nombre]) => nombre)).toEqual(["remata-login-desafio", "remata-login-desafio"]);
	});

	it("does not show the notice or commit a session when a marked challenge fails OTP validation", async () => {
		const { client, commit, get, set, consumir, update } = preparar({ debil: true });
		get.mockReturnValue({ value: desafio + ".r" });
		client.auth.verifyOtp.mockResolvedValue({ data: {}, error: { message: "bad token" } });

		expect(await verificar()).toEqual({
			status: "error", nextStepHref: null, usuario: "",
			message: "El código no es válido o venció. Volvé a iniciar sesión.",
		});
		expect(client.auth.verifyOtp).toHaveBeenCalledExactlyOnceWith({ phone: "+59172222299", token: "123456", type: "sms" });
		expect(consumir).not.toHaveBeenCalled();
		expect(aprobarMock).not.toHaveBeenCalled();
		expect(commit).not.toHaveBeenCalled();
		expect(update).not.toHaveBeenCalled();
		expect(set).not.toHaveBeenCalled();
	});

	it("clears a stale password change flag when the password already meets the rule", async () => {
		const { maybeSingle, rpc, update, commit } = preparar();
		maybeSingle.mockResolvedValue({ data: { id: "user-1", debe_cambiar_contrasena: true } });

		expect(await verificar()).toEqual({
			status: "success", nextStepHref: "/publicar", message: "Listo, ingresaste.", usuario: "",
		});
		expect(rpc.mock.calls.filter(([nombre]) => nombre === "marcar_contrasena_actualizada")).toEqual([
			["marcar_contrasena_actualizada", { p_usuario_id: "user-1" }],
		]);
		expect(update).not.toHaveBeenCalled();
		expect(commit).toHaveBeenCalledExactlyOnceWith(false);
	});

	it.each(["invalid code", "no cookie", "expired", "wrong code", "wrong user", "no session", "already consumed", "approval failed"])(
		"rejects %s without committing or enrolling", async (tipo) => {
			const { client, commit, get, set, consultar, consumir, maybeSingle } = preparar({ recordar: true });
			if (tipo === "no cookie") get.mockReturnValue(undefined);
			if (tipo === "expired") consultar.mockResolvedValue({ data: [] });
			if (tipo === "wrong code") client.auth.verifyOtp.mockResolvedValue({ data: {}, error: { message: "bad token" } });
			if (tipo === "wrong user") client.auth.verifyOtp.mockResolvedValue({ data: { user: { id: "other" }, session: {} } });
			if (tipo === "no session") client.auth.verifyOtp.mockResolvedValue({ data: { user: { id: "user-1" }, session: null } });
			if (tipo === "already consumed") consumir.mockResolvedValue({ data: [] });
			if (tipo === "approval failed") aprobarMock.mockResolvedValue(false);

			expect(await verificar(tipo === "invalid code" ? "x" : "123456")).toEqual({
				status: "error", nextStepHref: null, usuario: "",
				message: tipo === "approval failed"
					? "No pudimos iniciar tu sesión en este momento. Intentá de nuevo en un rato."
					: "El código no es válido o venció. Volvé a iniciar sesión.",
			});
			expect(consultar).toHaveBeenCalledTimes(["invalid code", "no cookie"].includes(tipo) ? 0 : 1);
			expect(client.auth.verifyOtp).toHaveBeenCalledTimes(["invalid code", "no cookie", "expired"].includes(tipo) ? 0 : 1);
			expect(consumir).toHaveBeenCalledTimes(["already consumed", "approval failed"].includes(tipo) ? 1 : 0);
			expect(aprobarMock).toHaveBeenCalledTimes(tipo === "approval failed" ? 1 : 0);
			expect(maybeSingle).not.toHaveBeenCalled();
			expect(commit).not.toHaveBeenCalled();
			expect(set.mock.calls.every(([, value]) => value === "")).toBe(true);
			if (tipo === "wrong code") expect(set).not.toHaveBeenCalled();
		},
	);
});
