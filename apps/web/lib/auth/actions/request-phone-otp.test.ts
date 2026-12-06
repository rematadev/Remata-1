import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { requestPhoneOtp } from "./request-phone-otp";
import { initialPhoneOtpActionState } from "./request-phone-otp-state";

const GENERICO = "Si el celular tiene una cuenta, te enviamos un código.";

class ClienteFalso {
	llamadasOtp: unknown[] = [];
	errorOtp: { message: string; code?: string; status?: number } | null = null;

	auth = {
		signInWithOtp: (args: unknown) => {
			this.llamadasOtp.push(args);
			return Promise.resolve({ data: {}, error: this.errorOtp });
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
	const cliente = new ClienteFalso();
	createClientMock.mockResolvedValue(cliente);
	return cliente;
}

afterEach(() => {
	createClientMock.mockReset();
});

describe("requestPhoneOtp (legacy SMS entry)", () => {
	it("never creates new accounts and answers generically", async () => {
		const cliente = preparar();

		const estado = await requestPhoneOtp(
			initialPhoneOtpActionState,
			formulario({ phone: "72222222", redirect: "/publicar" }),
		);

		expect(cliente.llamadasOtp).toEqual([
			{ phone: "+59172222222", options: { shouldCreateUser: false } },
		]);
		expect(estado).toEqual({
			status: "success",
			message: GENERICO,
			fieldErrors: {},
			nextStepHref: "/auth/verificar?phone=72222222&redirect=%2Fpublicar",
			phone: "72222222",
		});
	});

	it("answers a phone without an account exactly like one with an account", async () => {
		preparar();
		const conCuenta = await requestPhoneOtp(
			initialPhoneOtpActionState,
			formulario({ phone: "72222222" }),
		);

		const cliente = preparar();
		cliente.errorOtp = { message: "Signups not allowed for otp", code: "otp_disabled", status: 422 };
		const sinCuenta = await requestPhoneOtp(
			initialPhoneOtpActionState,
			formulario({ phone: "72222222" }),
		);

		expect(sinCuenta).toEqual(conCuenta);
	});

	it("keeps the generic answer when sending fails for another reason", async () => {
		const cliente = preparar();
		cliente.errorOtp = { message: "rate", code: "over_sms_send_rate_limit", status: 429 };

		const estado = await requestPhoneOtp(
			initialPhoneOtpActionState,
			formulario({ phone: "72222222" }),
		);

		expect(estado.status).toBe("success");
		expect(estado.message).toBe(GENERICO);
	});

	it("still rejects an invalid phone before calling Supabase", async () => {
		const cliente = preparar();

		const estado = await requestPhoneOtp(initialPhoneOtpActionState, formulario({ phone: "123" }));

		expect(cliente.llamadasOtp).toEqual([]);
		expect(estado.status).toBe("error");
		expect(estado.message).toBe("Revisa tu número e inténtalo de nuevo.");
	});
});
