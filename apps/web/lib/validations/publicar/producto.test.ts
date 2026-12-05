import { describe, expect, it } from "vitest";
import { publicarProductoSchema } from "./producto";

const base = {
	titulo: "iPhone 14 Pro Max",
	descripcion: "Usado seis meses, con caja y cargador.",
	categoriaId: "electronica",
	condicion: "como_nuevo",
	precioBase: "150",
	duracion: "1d",
};

function erroresIncremento(incrementoMinimo: string | number) {
	const result = publicarProductoSchema.safeParse({ ...base, incrementoMinimo });
	if (result.success) return { ok: true as const, errores: [] as string[] };
	return {
		ok: false as const,
		errores: result.error.flatten().fieldErrors.incrementoMinimo ?? [],
	};
}

describe("publicarProductoSchema incrementoMinimo", () => {
	it.each(["10", "20", "50", "100", 10])("acepta %s", (valor) => {
		const result = publicarProductoSchema.safeParse({
			...base,
			incrementoMinimo: valor,
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.incrementoMinimo).toBe(Number(valor));
		}
	});

	it("rechaza 5 con el mínimo de Bs 10", () => {
		expect(erroresIncremento("5")).toEqual({
			ok: false,
			errores: ["El incremento mínimo es Bs 10."],
		});
	});

	it("rechaza 15 por no ser múltiplo de 10", () => {
		expect(erroresIncremento("15")).toEqual({
			ok: false,
			errores: ["El incremento tiene que ser múltiplo de Bs 10."],
		});
	});

	it("rechaza el campo vacío", () => {
		expect(erroresIncremento("")).toEqual({
			ok: false,
			errores: ["El incremento mínimo es Bs 10."],
		});
	});

	it("mantiene el máximo de Bs 10.000", () => {
		expect(erroresIncremento("10000").ok).toBe(true);
		expect(erroresIncremento("10010")).toEqual({
			ok: false,
			errores: ["El incremento no puede superar Bs 10.000."],
		});
	});
});
