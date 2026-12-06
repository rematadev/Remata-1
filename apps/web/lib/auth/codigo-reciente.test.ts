import { describe, expect, it } from "vitest";
import {
	sesionTieneCodigoReciente,
	tokenTieneCodigoReciente,
} from "./codigo-reciente";

const AHORA_MS = Date.UTC(2026, 11, 5, 12, 0, 0);
const AHORA_S = AHORA_MS / 1000;

function base64url(valor: object | string) {
	const texto = typeof valor === "string" ? valor : JSON.stringify(valor);
	return Buffer.from(texto).toString("base64url");
}

function token(payload: object) {
	return `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(payload)}.firma`;
}

function conAmr(amr: unknown) {
	return token({ sub: "user-1", aal: "aal1", amr });
}

describe("tokenTieneCodigoReciente", () => {
	it("accepts an SMS code (amr otp) from a few seconds ago", () => {
		expect(
			tokenTieneCodigoReciente(conAmr([{ method: "otp", timestamp: AHORA_S - 5 }]), AHORA_MS),
		).toBe(true);
	});

	it("accepts an otp exactly 10 minutes old and rejects one older than that", () => {
		expect(
			tokenTieneCodigoReciente(conAmr([{ method: "otp", timestamp: AHORA_S - 600 }]), AHORA_MS),
		).toBe(true);
		expect(
			tokenTieneCodigoReciente(conAmr([{ method: "otp", timestamp: AHORA_S - 601 }]), AHORA_MS),
		).toBe(false);
	});

	it("rejects a password-only session", () => {
		expect(
			tokenTieneCodigoReciente(conAmr([{ method: "password", timestamp: AHORA_S - 5 }]), AHORA_MS),
		).toBe(false);
	});

	it("accepts a recent otp next to an older password entry", () => {
		expect(
			tokenTieneCodigoReciente(
				conAmr([
					{ method: "password", timestamp: AHORA_S - 5000 },
					{ method: "otp", timestamp: AHORA_S - 30 },
				]),
				AHORA_MS,
			),
		).toBe(true);
	});

	it("rejects an otp timestamp far in the future", () => {
		expect(
			tokenTieneCodigoReciente(conAmr([{ method: "otp", timestamp: AHORA_S + 3600 }]), AHORA_MS),
		).toBe(false);
	});

	it.each([
		["empty string", ""],
		["not a JWT", "no-es-un-token"],
		["payload is not JSON", `${base64url("{}")}.${base64url("nope{")}.firma`],
		["payload is not base64url", "aaa.%%%.bbb"],
		["missing amr", token({ sub: "user-1" })],
		["amr is not an array", conAmr("otp")],
		["timestamp is not a number", conAmr([{ method: "otp", timestamp: String(AHORA_S) }])],
		["amr entry is null", conAmr([null])],
	])("rejects a malformed token (%s)", (_caso, valor) => {
		expect(tokenTieneCodigoReciente(valor, AHORA_MS)).toBe(false);
	});
});

describe("sesionTieneCodigoReciente", () => {
	function cliente(session: { access_token: string } | null, error: { message: string } | null = null) {
		return {
			auth: {
				getSession: () => Promise.resolve({ data: { session }, error }),
			},
		};
	}

	it("reads the current session access token", async () => {
		const reciente = conAmr([{ method: "otp", timestamp: Math.floor(Date.now() / 1000) - 5 }]);
		await expect(sesionTieneCodigoReciente(cliente({ access_token: reciente }))).resolves.toBe(true);
	});

	it("rejects a missing session, a session error and an old code", async () => {
		const viejo = conAmr([{ method: "otp", timestamp: Math.floor(Date.now() / 1000) - 3600 }]);
		await expect(sesionTieneCodigoReciente(cliente(null))).resolves.toBe(false);
		await expect(
			sesionTieneCodigoReciente(cliente({ access_token: "x" }, { message: "boom" })),
		).resolves.toBe(false);
		await expect(sesionTieneCodigoReciente(cliente({ access_token: viejo }))).resolves.toBe(false);
	});
});
