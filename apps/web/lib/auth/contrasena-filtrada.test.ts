import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTRASENA_FILTRADA, contrasenaFiltrada } from "./contrasena-filtrada";

// SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
const PREFIJO = "5BAA6";
const SUFIJO = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";
const HASH = `${PREFIJO}${SUFIJO}`;

type Llamada = { url: string; init: RequestInit | undefined };

function fetchFalso(respuesta: () => Promise<Response>) {
	const llamadas: Llamada[] = [];
	const impl = (input: RequestInfo | URL, init?: RequestInit) => {
		llamadas.push({ url: String(input), init });
		return respuesta();
	};
	return { llamadas, impl: impl as typeof fetch };
}

const cuerpo = (lineas: string[]) => () =>
	Promise.resolve(new Response(lineas.join("\r\n"), { status: 200 }));

function textoDeLogs(spy: ReturnType<typeof vi.spyOn>) {
	return JSON.stringify(spy.mock.calls, (_clave, valor: unknown) =>
		valor instanceof Error ? `${valor.name}: ${valor.message}` : valor,
	);
}

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("contrasenaFiltrada", () => {
	it("exports the exact rejection message", () => {
		expect(CONTRASENA_FILTRADA).toBe("Esa contraseña apareció en filtraciones de datos. Elegí otra.");
	});

	it("sends only the 5-char SHA-1 prefix with padding and a neutral User-Agent", async () => {
		const { llamadas, impl } = fetchFalso(cuerpo([`${SUFIJO}:3861493`]));

		await contrasenaFiltrada("password", impl);

		expect(llamadas).toHaveLength(1);
		expect(llamadas[0]?.url).toBe(`https://api.pwnedpasswords.com/range/${PREFIJO}`);
		const headers = new Headers(llamadas[0]?.init?.headers);
		expect(headers.get("Add-Padding")).toBe("true");
		expect(headers.get("User-Agent")).toBe("Remata-password-check");
		expect(llamadas[0]?.init?.method ?? "GET").toBe("GET");
		expect(llamadas[0]?.init?.body).toBeUndefined();
		expect(llamadas[0]?.init?.signal).toBeInstanceOf(AbortSignal);
		const enviado = JSON.stringify({ url: llamadas[0]?.url, headers: [...headers] });
		expect(enviado).not.toContain(SUFIJO);
		// The host is "pwnedpasswords", so check the path, not the whole URL.
		expect(new URL(llamadas[0]?.url ?? "").pathname).toBe(`/range/${PREFIJO}`);
		// No other header carries anything.
		expect([...headers]).toEqual([
			["add-padding", "true"],
			["user-agent", "Remata-password-check"],
		]);
	});

	it("returns true when the suffix appears with a positive count", async () => {
		const { impl } = fetchFalso(
			cuerpo(["0018A45C4D1DEF81644B54AB7F969B88D65:1", `${SUFIJO}:3861493`, "00D4F6E8FA6EECAD2A3AA415EEC418D38EC:2"]),
		);

		await expect(contrasenaFiltrada("password", impl)).resolves.toBe(true);
	});

	it("matches a lowercase suffix in the response", async () => {
		const { impl } = fetchFalso(cuerpo([`${SUFIJO.toLowerCase()}:5`]));

		await expect(contrasenaFiltrada("password", impl)).resolves.toBe(true);
	});

	it("returns false when the suffix is not in the range", async () => {
		const { impl } = fetchFalso(cuerpo(["0018A45C4D1DEF81644B54AB7F969B88D65:1"]));

		await expect(contrasenaFiltrada("password", impl)).resolves.toBe(false);
	});

	it("ignores padding entries with count 0", async () => {
		const { impl } = fetchFalso(cuerpo(["0018A45C4D1DEF81644B54AB7F969B88D65:1", `${SUFIJO}:0`]));

		await expect(contrasenaFiltrada("password", impl)).resolves.toBe(false);
	});

	it("returns null on an HTTP error and logs without the password or hash", async () => {
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { impl } = fetchFalso(() => Promise.resolve(new Response("boom", { status: 500 })));

		await expect(contrasenaFiltrada("password", impl)).resolves.toBeNull();

		expect(consola).toHaveBeenCalled();
		const logs = textoDeLogs(consola);
		expect(logs).not.toContain("password");
		expect(logs).not.toContain(HASH);
		expect(logs).not.toContain(SUFIJO);
	});

	it("returns null on a network error and logs without the password or hash", async () => {
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { impl } = fetchFalso(() => Promise.reject(new TypeError("fetch failed")));

		await expect(contrasenaFiltrada("password", impl)).resolves.toBeNull();

		expect(consola).toHaveBeenCalled();
		const logs = textoDeLogs(consola);
		expect(logs).not.toContain("password");
		expect(logs).not.toContain(HASH);
	});

	it("gives up after 3 seconds and returns null", async () => {
		vi.useFakeTimers();
		const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
		let senal: AbortSignal | undefined;
		const impl = ((_input: RequestInfo | URL, init?: RequestInit) => {
			senal = init?.signal ?? undefined;
			return new Promise<Response>((_resolve, reject) => {
				senal?.addEventListener("abort", () => {
					reject(new DOMException("This operation was aborted", "AbortError"));
				});
			});
		}) as typeof fetch;

		const resultado = contrasenaFiltrada("password", impl);
		await vi.advanceTimersByTimeAsync(2999);
		expect(senal?.aborted).toBe(false);
		await vi.advanceTimersByTimeAsync(1);

		await expect(resultado).resolves.toBeNull();
		expect(senal?.aborted).toBe(true);
		expect(consola).toHaveBeenCalled();
		const logs = textoDeLogs(consola);
		expect(logs).not.toContain("password");
		expect(logs).not.toContain(HASH);
	});
});
