import { describe, expect, it } from "vitest";
import {
	CONTRASENA_NO_CUMPLE_REQUISITOS,
	cumpleReglasContrasena,
	estadoReglasContrasena,
	passwordSchema,
} from "./password";

const LARGO = "La contraseña necesita al menos 8 caracteres.";
const MAYUSCULA = "Agregá al menos una letra mayúscula.";
const MINUSCULA = "Agregá al menos una letra minúscula.";
const NUMERO = "Agregá al menos un número.";
const SIMBOLO = "Agregá al menos un símbolo (por ejemplo # ! @ -).";
const DEMASIADO_LARGA = "La contraseña es demasiado larga.";

function mensajes(password: string) {
	const parsed = passwordSchema.safeParse(password);
	return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
}

describe("passwordSchema", () => {
	it("accepts the spec example Remata#2026", () => {
		expect(passwordSchema.safeParse("Remata#2026")).toEqual({ success: true, data: "Remata#2026" });
	});

	it.each([
		["Rem#20a", [LARGO]],
		["remata#2026", [MAYUSCULA]],
		["REMATA#2026", [MINUSCULA]],
		["Remata#Scz", [NUMERO]],
		["Remata2026", [SIMBOLO]],
	])("rejects %j with exactly its rule message", (password, esperados) => {
		expect(mensajes(password)).toEqual(esperados);
	});

	// Same symbol set Supabase Auth accepts for lower_upper_letters_digits_symbols.
	it.each([..."!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~"])("counts %j as a symbol", (simbolo) => {
		expect(mensajes(`Remata2026${simbolo}`)).toEqual([]);
	});

	it.each([" ", "¿", "€", "¡"])("does not count %j as a symbol (Supabase would reject it)", (caracter) => {
		expect(mensajes(`Remata2026${caracter}`)).toEqual([SIMBOLO]);
	});

	it("reports every failing rule at once, in order", () => {
		expect(mensajes("corta")).toEqual([LARGO, MAYUSCULA, NUMERO, SIMBOLO]);
		expect(mensajes("")).toEqual([LARGO, MAYUSCULA, MINUSCULA, NUMERO, SIMBOLO]);
	});

	it("accepts exactly 8 characters and 72 bytes", () => {
		expect(mensajes("Abcdef1#")).toEqual([]);
		expect(mensajes(`Ab1#${"x".repeat(68)}`)).toEqual([]);
	});

	it("rejects 73 ASCII bytes as too long", () => {
		expect(mensajes(`Ab1#${"x".repeat(69)}`)).toEqual([DEMASIADO_LARGA]);
	});

	it("counts the limit in UTF-8 bytes, not characters", () => {
		// "ñ" is 2 bytes: 4 + 34*2 = 72 bytes passes, 4 + 35*2 = 74 bytes fails
		// even though it is only 39 characters.
		expect(mensajes(`Ab1#${"ñ".repeat(34)}`)).toEqual([]);
		expect(mensajes(`Ab1#${"ñ".repeat(35)}`)).toEqual([DEMASIADO_LARGA]);
		// 4-byte emoji: 4 + 17*4 = 72 passes, 4 + 18*4 = 76 fails.
		expect(mensajes(`Ab1#${"🔒".repeat(17)}`)).toEqual([]);
		expect(mensajes(`Ab1#${"🔒".repeat(18)}`)).toEqual([DEMASIADO_LARGA]);
	});
});

describe("cumpleReglasContrasena", () => {
	it("is true only for a compliant password", () => {
		expect(cumpleReglasContrasena("Remata#2026")).toBe(true);
		expect(cumpleReglasContrasena("clave-segura")).toBe(false);
		expect(cumpleReglasContrasena(`Ab1#${"x".repeat(69)}`)).toBe(false);
	});
});

describe("estadoReglasContrasena", () => {
	it("reports each checklist rule as met or unmet", () => {
		expect(estadoReglasContrasena("remata2")).toEqual([
			{ id: "largo", etiqueta: "8 caracteres o más", cumple: false },
			{ id: "mayuscula", etiqueta: "Una letra mayúscula", cumple: false },
			{ id: "minuscula", etiqueta: "Una letra minúscula", cumple: true },
			{ id: "numero", etiqueta: "Un número", cumple: true },
			{ id: "simbolo", etiqueta: "Un símbolo (# ! @ -)", cumple: false },
		]);
	});
});

describe("CONTRASENA_NO_CUMPLE_REQUISITOS", () => {
	it("is the generic weak_password message", () => {
		expect(CONTRASENA_NO_CUMPLE_REQUISITOS).toBe(
			"La contraseña no cumple los requisitos de seguridad.",
		);
	});
});
