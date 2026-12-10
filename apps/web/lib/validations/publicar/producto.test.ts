import { describe, expect, it } from "vitest";
import { publicarProductoSchema } from "./producto";

const base = {
	titulo: "iPhone 14 Pro Max",
	descripcion: "Usado seis meses, con caja y cargador.",
	categoriaId: "electronica",
	subcategoriaId: "electronica-celulares",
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

describe("publicarProductoSchema subcategoriaId", () => {
	const valido = { ...base, incrementoMinimo: "10" };

	function erroresSubcategoria(input: Record<string, unknown>) {
		const result = publicarProductoSchema.safeParse(input);
		if (result.success) return { ok: true as const, errores: [] as string[] };
		return {
			ok: false as const,
			errores: result.error.flatten().fieldErrors.subcategoriaId ?? [],
		};
	}

	it("acepta una subcategoría de la categoría elegida", () => {
		const result = publicarProductoSchema.safeParse(valido);
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.subcategoriaId).toBe("electronica-celulares");
		}
	});

	it("rechaza la subcategoría faltante", () => {
		const sinSubcategoria: Record<string, unknown> = { ...valido };
		delete sinSubcategoria.subcategoriaId;
		expect(erroresSubcategoria(sinSubcategoria)).toEqual({
			ok: false,
			errores: ["Elegí una subcategoría."],
		});
		expect(erroresSubcategoria({ ...valido, subcategoriaId: "" })).toEqual({
			ok: false,
			errores: ["Elegí una subcategoría."],
		});
	});

	it("rechaza una subcategoría que no es de la categoría elegida", () => {
		expect(
			erroresSubcategoria({ ...valido, subcategoriaId: "hogar-muebles" }),
		).toEqual({
			ok: false,
			errores: ["La subcategoría no corresponde a la categoría elegida."],
		});
	});
});
