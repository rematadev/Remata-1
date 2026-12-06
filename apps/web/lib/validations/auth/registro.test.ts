import { describe, expect, it } from "vitest";
import { nombreUsuarioSchema } from "./nombre-usuario";
import { registroSchema } from "./registro";

const valido = {
	nombreUsuario: "diego_scz",
	phone: "72222299",
	password: "Remata#2026",
	confirmarPassword: "Remata#2026",
};

function erroresDe(input: Record<string, string>) {
	const parsed = registroSchema.safeParse(input);
	expect(parsed.success).toBe(false);
	return parsed.success ? {} : parsed.error.flatten().fieldErrors;
}

describe("registroSchema", () => {
	it("accepts a valid signup and normalizes the username to lowercase", () => {
		const parsed = registroSchema.safeParse({
			...valido,
			nombreUsuario: "  Diego_SCZ ",
		});

		expect(parsed.success).toBe(true);
		expect(parsed.success && parsed.data).toEqual({
			nombreUsuario: "diego_scz",
			phone: "72222299",
			password: "Remata#2026",
		});
	});

	it("requires a username", () => {
		expect(erroresDe({ ...valido, nombreUsuario: "  " })).toEqual({
			nombreUsuario: ["Elegí un nombre de usuario."],
		});
	});

	it.each(["ab", "abcdefghijklmnopqrstu", "diego scz", "diego-scz", "diegó"])(
		"rejects the username %j with the format message",
		(nombreUsuario) => {
			expect(erroresDe({ ...valido, nombreUsuario })).toEqual({
				nombreUsuario: [
					"El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.",
				],
			});
		},
	);

	it("accepts the 3 and 20 character boundaries", () => {
		expect(nombreUsuarioSchema.safeParse("abc").success).toBe(true);
		expect(nombreUsuarioSchema.safeParse("abcdefghijklmnopqrst").success).toBe(
			true,
		);
	});

	it("requires a phone", () => {
		expect(erroresDe({ ...valido, phone: "" })).toEqual({
			phone: ["Compártenos tu celular para enviarte el código."],
		});
	});

	it("rejects a phone that is not 8 digits", () => {
		expect(erroresDe({ ...valido, phone: "7222229" })).toEqual({
			phone: ["Tu celular debe tener 8 dígitos."],
		});
	});

	it("rejects a phone that does not start with 6 or 7", () => {
		expect(erroresDe({ ...valido, phone: "52222299" })).toEqual({
			phone: ["Revisa tu número: en Bolivia suele empezar con 6 o 7."],
		});
	});

	it("rejects a password shorter than 8 characters", () => {
		expect(
			erroresDe({ ...valido, password: "Cort#12", confirmarPassword: "Cort#12" }),
		).toEqual({
			password: ["La contraseña necesita al menos 8 caracteres."],
		});
	});

	it("accepts a password of exactly 8 characters that meets every rule", () => {
		expect(
			registroSchema.safeParse({
				...valido,
				password: "Abcdef1#",
				confirmarPassword: "Abcdef1#",
			}).success,
		).toBe(true);
	});

	it("lists every failing password rule for the field", () => {
		expect(
			erroresDe({ ...valido, password: "12345678", confirmarPassword: "12345678" }),
		).toEqual({
			password: [
				"Agregá al menos una letra mayúscula.",
				"Agregá al menos una letra minúscula.",
				"Agregá al menos un símbolo (por ejemplo # ! @ -).",
			],
		});
	});

	it("rejects a password longer than 72 bytes", () => {
		const larga = `Ab1#${"ñ".repeat(35)}`;
		expect(
			erroresDe({ ...valido, password: larga, confirmarPassword: larga }),
		).toEqual({
			password: ["La contraseña es demasiado larga."],
		});
	});

	it("requires the password confirmation", () => {
		expect(erroresDe({ ...valido, confirmarPassword: "" })).toEqual({
			confirmarPassword: ["Confirmá tu contraseña."],
		});
	});

	it("rejects a confirmation that does not match", () => {
		expect(erroresDe({ ...valido, confirmarPassword: "otra-clave" })).toEqual({
			confirmarPassword: ["Las contraseñas no coinciden."],
		});
	});
});
