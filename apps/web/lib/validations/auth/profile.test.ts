import { describe, expect, it } from "vitest";
import { CIUDADES_BOLIVIA } from "@/lib/supabase/types";
import {
	datosCuentaSchema,
	normalizeStoreSlug,
	profileCompletionSchema,
	storeSlugSchema,
} from "./profile";

describe("store slug validation", () => {
	it("normalizes user-entered store slugs", () => {
		expect(normalizeStoreSlug("  Mi Tienda!!! Remata  ")).toBe(
			"mi-tienda-remata",
		);
	});

	it("rejects slugs that are too short after normalization", () => {
		const parsed = storeSlugSchema.safeParse(" a! ");

		expect(parsed.success).toBe(false);
	});
});

const DATOS_VALIDOS = {
	nombre: "  María José ",
	apellido: " Pérez-Gómez ",
	email: "  Maria.Perez@Example.COM ",
	ciudad: "Cochabamba",
	zona: " Cala Cala ",
	mostrarTelefono: true,
};

function erroresDe(resultado: { success: boolean; error?: { flatten: () => { fieldErrors: object } } }) {
	return resultado.success ? {} : resultado.error?.flatten().fieldErrors;
}

describe("datosCuentaSchema", () => {
	it("trims nombre/apellido/zona and trims + lowercases the email", () => {
		expect(datosCuentaSchema.parse(DATOS_VALIDOS)).toEqual({
			nombre: "María José",
			apellido: "Pérez-Gómez",
			email: "maria.perez@example.com",
			ciudad: "Cochabamba",
			zona: "Cala Cala",
			mostrarTelefono: true,
		});
	});

	it("makes ciudad and zona optional and mostrarTelefono false by default", () => {
		expect(
			datosCuentaSchema.parse({ nombre: "Ana", apellido: "Rojas", email: "ana@example.com", ciudad: "", zona: "  " }),
		).toEqual({
			nombre: "Ana",
			apellido: "Rojas",
			email: "ana@example.com",
			ciudad: null,
			zona: null,
			mostrarTelefono: false,
		});
	});

	it("asks for the three required fields with exact messages", () => {
		const resultado = datosCuentaSchema.safeParse({ nombre: "  ", apellido: "", email: "" });

		expect(erroresDe(resultado)).toEqual({
			nombre: ["Ingresá tu nombre."],
			apellido: ["Ingresá tu apellido."],
			email: ["Ingresá un email válido."],
		});
	});

	it.each(["A", "Juan3", "Ana@", "--", "a".repeat(41)])("rejects the nombre %j with the format message", (nombre) => {
		const resultado = datosCuentaSchema.safeParse({ ...DATOS_VALIDOS, nombre, apellido: nombre });

		expect(erroresDe(resultado)).toEqual({
			nombre: ["Tu nombre tiene que tener entre 2 y 40 letras (podés usar espacios, apóstrofo o guion)."],
			apellido: ["Tu apellido tiene que tener entre 2 y 40 letras (podés usar espacios, apóstrofo o guion)."],
		});
	});

	it.each(["Lu", "O'Connor", "Ñuflo Müller", "a".repeat(40)])("accepts the nombre %j", (nombre) => {
		expect(datosCuentaSchema.safeParse({ ...DATOS_VALIDOS, nombre, apellido: nombre }).success).toBe(true);
	});

	it.each(["ana", "ana@example", "ana rojas@example.com", "a@b@example.com"])("rejects the email %j", (email) => {
		expect(erroresDe(datosCuentaSchema.safeParse({ ...DATOS_VALIDOS, email }))).toEqual({
			email: ["Ingresá un email válido."],
		});
	});

	it("rejects a city outside the list and a zona over 60 characters", () => {
		const resultado = datosCuentaSchema.safeParse({ ...DATOS_VALIDOS, ciudad: "Santa Cruz", zona: "z".repeat(61) });

		expect(erroresDe(resultado)).toEqual({
			ciudad: ["Elegí una ciudad de la lista."],
			zona: ["La zona puede tener hasta 60 caracteres."],
		});
	});

	it("accepts every city of the list, starting with Santa Cruz de la Sierra", () => {
		expect(CIUDADES_BOLIVIA[0]).toBe("Santa Cruz de la Sierra");
		for (const ciudad of CIUDADES_BOLIVIA) {
			expect(datosCuentaSchema.safeParse({ ...DATOS_VALIDOS, ciudad }).success).toBe(true);
		}
	});
});

describe("profileCompletionSchema", () => {
	it("combines the account data with phone, seller toggle and slug", () => {
		expect(
			profileCompletionSchema.parse({ ...DATOS_VALIDOS, phone: "71111111", isSeller: true, storeSlug: " Mi Tienda " }),
		).toEqual({
			nombre: "María José",
			apellido: "Pérez-Gómez",
			email: "maria.perez@example.com",
			ciudad: "Cochabamba",
			zona: "Cala Cala",
			mostrarTelefono: true,
			phone: "71111111",
			isSeller: true,
			storeSlug: "mi-tienda",
		});
	});

	it("keeps requiring a slug for sellers", () => {
		const resultado = profileCompletionSchema.safeParse({ ...DATOS_VALIDOS, phone: "71111111", isSeller: true });

		expect(erroresDe(resultado)).toEqual({ storeSlug: ["Elige el nombre corto de tu tienda."] });
	});

	it("requires nombre, apellido and email", () => {
		const resultado = profileCompletionSchema.safeParse({ phone: "71111111", isSeller: false, nombre: "", apellido: "", email: "" });

		expect(erroresDe(resultado)).toEqual({
			nombre: ["Ingresá tu nombre."],
			apellido: ["Ingresá tu apellido."],
			email: ["Ingresá un email válido."],
		});
	});
});
