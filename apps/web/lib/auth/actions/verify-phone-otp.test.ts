import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { verifyPhoneOtp } from "./verify-phone-otp";
import { initialVerifyOtpActionState } from "./verify-phone-otp-state";

class ClienteFalso {
	llamadasVerify: unknown[] = [];
	errorVerify: { message: string } | null = null;
	perfil: { id: string; nombre_usuario: string | null } | null = null;

	rpc = vi.fn().mockResolvedValue({data:true,error:null});
  auth = {
    signOut: vi.fn().mockResolvedValue({error:null}),
		verifyOtp: (args: unknown) => {
			this.llamadasVerify.push(args);
			return Promise.resolve({ data: {}, error: this.errorVerify });
		},
		getUser: () =>
			Promise.resolve({
				data: { user: { id: "nuevo-1", phone: "59172222299" } },
				error: null,
			}),
	};

	schema() {
		return this;
	}

	from() {
		return {
			select: () => ({
				eq: () => ({
					maybeSingle: () => Promise.resolve({ data: this.perfil, error: null }),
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

afterEach(() => {
	createClientMock.mockReset();
});

describe("verifyPhoneOtp in registro mode", () => {
	it("confirms the signup with type sms and sends the new account to completar-perfil", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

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
	});

	it("shows a registro-specific error when the code does not match", async () => {
		const cliente = new ClienteFalso();
		cliente.errorVerify = { message: "Token has expired or is invalid" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await verifyPhoneOtp(
			initialVerifyOtpActionState,
			formulario({ phone: "72222299", code: "000000", modo: "registro" }),
		);

		expect(estado.status).toBe("error");
		expect(estado.message).toBe(
			"Ese código no coincide o ya venció. Revisalo e intentá de nuevo.",
		);
		expect(estado.redirectTo).toBeNull();
	});
});

describe("verifyPhoneOtp without mode (login with code, unchanged)", () => {
	it("keeps verifying with type sms and the previous no-profile message", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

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
	});

	it("sends an existing account without a username to crear-acceso", async () => {
		const cliente = new ClienteFalso();
		cliente.perfil = { id: "nuevo-1", nombre_usuario: null };
		createClientMock.mockResolvedValue(cliente);

		const estado = await verifyPhoneOtp(
			initialVerifyOtpActionState,
			formulario({ phone: "72222299", code: "123456", redirect: "/publicar" }),
		);

		expect(estado).toEqual({
			status: "success",
			message: "Código confirmado. Ahora elegí tu usuario y contraseña.",
			fieldErrors: {},
			redirectTo: "/auth/crear-acceso?redirect=%2Fpublicar",
			requiresProfileCompletion: false,
		});
	});

	it("sends an existing account with a username to the safe redirect", async () => {
		const cliente = new ClienteFalso();
		cliente.perfil = { id: "nuevo-1", nombre_usuario: "diego_scz" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await verifyPhoneOtp(
			initialVerifyOtpActionState,
			formulario({ phone: "72222299", code: "123456", redirect: "/publicar" }),
		);

		expect(estado.status).toBe("success");
		expect(estado.redirectTo).toBe("/publicar");
	});
});
it('revokes a restricted SMS session before profile resolution', async () => {
  const cliente = new ClienteFalso();
  cliente.rpc.mockResolvedValue({data:false,error:null});
  createClientMock.mockResolvedValue(cliente);
  const estado = await verifyPhoneOtp(initialVerifyOtpActionState,formulario({phone:'72222299',code:'123456'}));
  expect(estado).toEqual({status:'error',message:'Tu cuenta está suspendida.',fieldErrors:{},redirectTo:null,requiresProfileCompletion:false});
  expect(cliente.auth.signOut).toHaveBeenCalledWith({scope:'local'});
});
