import { afterEach, describe, expect, it, vi } from "vitest";

const { createAdminMock, setCookie } = vi.hoisted(() => ({ createAdminMock: vi.fn(), setCookie: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: setCookie }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: createAdminMock }));

function tokenAlta(role = 'remata_alta') {
	const claims = { role, sub: 'nuevo-1', session_id: 'sesion', amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) }] };
	return `jwt.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.firma`;
}

const { createPendingMock, commitMock } = vi.hoisted(() => ({
	createPendingMock: vi.fn(),
	commitMock: vi.fn(),
}));
vi.mock("@/lib/supabase/pending", () => ({
	createPendingSupabaseClient: createPendingMock,
}));

import { verifyPhoneOtp } from "./verify-phone-otp";
import { initialVerifyOtpActionState } from "./verify-phone-otp-state";

class ClienteFalso {
	llamadasVerify: unknown[] = [];
	errorVerify: { message: string } | null = null;
	perfil: { id: string; nombre_usuario: string | null; nombre?: string; apellido?: string; email?: string } | null = null;
	token = tokenAlta();
	errorPerfil: { message: string } | null = null;

	rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'role remata_alta does not exist' } });
	moderar = vi.fn().mockResolvedValue({ data: true, error: null });
	auth = {
		getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'nuevo-1', phone: '59172222299', phone_confirmed_at: 'confirmado' } }, error: null }),
		signOut: vi.fn().mockResolvedValue({ error: null }),
		verifyOtp: (args: unknown) => {
			this.llamadasVerify.push(args);
			return Promise.resolve({
				data: { session: this.errorVerify ? null : { access_token: this.token, user: { id: "no-confiable" } } },
				error: this.errorVerify,
			});
		},
	};

	schema() {
		return this;
	}

	from = vi.fn(() => {
		return {
			select: () => ({
				eq: () => ({
					maybeSingle: () => Promise.resolve({ data: this.perfil, error: this.errorPerfil }),
				}),
			}),
		};
	});
}

function formulario(campos: Record<string, string>): FormData {
	const datos = new FormData();
	for (const [clave, valor] of Object.entries(campos)) {
		datos.set(clave, valor);
	}
	return datos;
}

function preparar() {
	const cliente = new ClienteFalso();
	createPendingMock.mockResolvedValue({ client: cliente, commit: commitMock });
	createAdminMock.mockReturnValue({ rpc: cliente.moderar, from: cliente.from });
	return cliente;
}

afterEach(() => {
	createPendingMock.mockReset();
	commitMock.mockReset();
	createAdminMock.mockReset();
	setCookie.mockReset();
});

describe("verifyPhoneOtp in registro mode", () => {
	it("confirms the signup without trying to query Postgres as remata_alta", async () => {
		const cliente = preparar();
		const estado = await verifyPhoneOtp(
			initialVerifyOtpActionState,
			formulario({ phone: "72222299", code: "123456", modo: "registro", redirect: "/publicar" }),
		);

		expect(cliente.llamadasVerify).toEqual([
			{ phone: "+59172222299", token: "123456", type: "sms" },
		]);
		expect(estado).toEqual({
			status: "success",
			message: "Celular verificado. Falta un paso breve para dejar tu cuenta lista.",
			fieldErrors: {},
			redirectTo: "/auth/completar-perfil?redirect=%2Fpublicar",
			requiresProfileCompletion: true,
		});
		expect(commitMock).not.toHaveBeenCalled();
		expect(cliente.rpc).not.toHaveBeenCalled();
		expect(cliente.auth.getUser).toHaveBeenCalledExactlyOnceWith(cliente.token);
		expect(cliente.moderar).toHaveBeenCalledExactlyOnceWith('cuenta_habilitada_recuperacion', { p_usuario_id: 'nuevo-1' });
		expect(setCookie).toHaveBeenCalledExactlyOnceWith('remata-alta', cliente.token, { path: '/auth', httpOnly: true, sameSite: 'lax', secure: false, maxAge: 600 });
	});

	it("shows a registro-specific error when the code does not match", async () => {
		const cliente = preparar();
		cliente.errorVerify = { message: "Token has expired or is invalid" };
		const estado = await verifyPhoneOtp(
			initialVerifyOtpActionState,
			formulario({ phone: "72222299", code: "000000", modo: "registro" }),
		);

		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"Ese código no coincide o ya venció. Revisalo e intentá de nuevo.",
		);
		expect(estado.redirectTo).toBeNull();
		expect(commitMock).not.toHaveBeenCalled();
		expect(setCookie).not.toHaveBeenCalled();
	});
});

describe("verifyPhoneOtp for legacy access setup", () => {
	it("keeps verifying with type sms and the previous no-profile message", async () => {
		const cliente = preparar();
		const estado = await verifyPhoneOtp(
			initialVerifyOtpActionState,
			formulario({ phone: "72222299", code: "123456" }),
		);

		expect(cliente.llamadasVerify).toEqual([
			{ phone: "+59172222299", token: "123456", type: "sms" },
		]);
		expect(estado.message).toBe(
			"Código confirmado. Falta un paso breve para dejar tu cuenta lista.",
		);
		expect(estado.redirectTo).toBe("/auth/completar-perfil");
		expect(commitMock).not.toHaveBeenCalled();
		expect(setCookie).toHaveBeenCalledOnce();
	});

	it.each([undefined, "registro"])("sends a legacy profile to crear-acceso (modo %s)", async (modo) => {
		const cliente = preparar();
		cliente.perfil = { id: "nuevo-1", nombre_usuario: null, nombre: "Diego", apellido: "Suárez", email: "diego@example.com" };
		const datos = formulario({ phone: "72222299", code: "123456", redirect: "/publicar" });
		if (modo) datos.set("modo", modo);
		const estado = await verifyPhoneOtp(initialVerifyOtpActionState, datos);

		expect(estado).toEqual({
			status: "success",
			message: "Código confirmado. Ahora elegí tu usuario y contraseña.",
			fieldErrors: {},
			redirectTo: "/auth/crear-acceso?redirect=%2Fpublicar",
			requiresProfileCompletion: false,
		});
		expect(commitMock).not.toHaveBeenCalled();
		expect(setCookie).toHaveBeenCalledOnce();
	});

	it.each([undefined, "registro"])("rejects SMS-only access for a profile with a username (modo %s)", async (modo) => {
		const cliente = preparar();
		cliente.perfil = { id: "nuevo-1", nombre_usuario: "diego_scz" };
		const datos = formulario({ phone: "72222299", code: "123456", redirect: "/publicar" });
		if (modo) datos.set("modo", modo);
		const estado = await verifyPhoneOtp(initialVerifyOtpActionState, datos);

		expect(estado).toEqual({
			status: "error",
			message: "Si ya tenés usuario, ingresá con tu usuario y contraseña. Si no, pedí un código nuevo.",
			fieldErrors: {},
			redirectTo: null,
			requiresProfileCompletion: false,
		});
		expect(commitMock).not.toHaveBeenCalled();
	});

	it("does not publish a session when profile lookup fails", async () => {
		const cliente = preparar();
		cliente.errorPerfil = { message: "unavailable" };
		const estado = await verifyPhoneOtp(
			initialVerifyOtpActionState,
			formulario({ phone: "72222299", code: "123456" }),
		);

		expect(estado).toEqual({
			status: "error",
			message: "Validamos el código, pero no pudimos revisar tu cuenta. Intentá otra vez en un rato.",
			fieldErrors: {},
			redirectTo: null,
			requiresProfileCompletion: false,
		});
		expect(commitMock).not.toHaveBeenCalled();
	});
});

it("revokes a restricted SMS session before profile resolution", async () => {
	const cliente = preparar();
	cliente.moderar.mockResolvedValue({ data: false, error: null });
	const estado = await verifyPhoneOtp(
		initialVerifyOtpActionState,
		formulario({ phone: "72222299", code: "123456" }),
	);
	expect(estado).toEqual({
		status: "error",
		message: "Tu cuenta está suspendida.",
		fieldErrors: {},
		redirectTo: null,
		requiresProfileCompletion: false,
	});
	expect(cliente.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
	expect(commitMock).not.toHaveBeenCalled();
});

it('keeps a legacy profile with missing details restricted', async () => {
	const cliente = preparar();
	cliente.perfil = { id: 'nuevo-1', nombre_usuario: null, nombre: 'Diego' };
	const estado = await verifyPhoneOtp(initialVerifyOtpActionState,
		formulario({ phone: '72222299', code: '123456', redirect: '//fuera.example.com' }));
	expect(estado.redirectTo).toBe('/auth/completar-perfil');
	expect(estado.requiresProfileCompletion).toBe(true);
	expect(setCookie).toHaveBeenCalledOnce();
	expect(commitMock).not.toHaveBeenCalled();
});

it('never publishes a token with a normal or pending role', async () => {
	const cliente = preparar();
	cliente.token = tokenAlta('remata_pendiente');
	const estado = await verifyPhoneOtp(initialVerifyOtpActionState, formulario({ phone: '72222299', code: '123456' }));
	expect(estado.status).toBe('error');
	expect(estado.redirectTo).toBeNull();
	expect(createAdminMock).not.toHaveBeenCalled();
	expect(setCookie).not.toHaveBeenCalled();
	expect(commitMock).not.toHaveBeenCalled();
});
