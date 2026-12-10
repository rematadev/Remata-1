import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Estrella } from "./estrella";

afterEach(cleanup);

function svgDe(estado: "llena" | "vacia" | "previa") {
	const { container } = render(<Estrella estado={estado} />);
	const svg = container.querySelector("svg");
	if (!svg) throw new Error("sin svg");
	return svg;
}

describe("Estrella", () => {
	it("llena y vacía difieren en relleno y trazo, no solo en color", () => {
		const llena = svgDe("llena");
		const vacia = svgDe("vacia");
		expect(llena.getAttribute("fill")).toBe("currentColor");
		expect(vacia.getAttribute("fill")).toBe("none");
		expect(llena.getAttribute("stroke-width")).toBe("0");
		expect(vacia.getAttribute("stroke-width")).toBe("1.5");
		expect(llena.getAttribute("data-estado")).toBe("llena");
		expect(vacia.getAttribute("data-estado")).toBe("vacia");
	});

	it("la vista previa (hover) difiere de la seleccionada", () => {
		const previa = svgDe("previa");
		const llena = svgDe("llena");
		expect(previa.getAttribute("fill-opacity")).toBe("0.3");
		expect(llena.getAttribute("fill-opacity")).toBe("1");
		expect(previa.getAttribute("stroke-width")).toBe("1.5");
		expect(previa.getAttribute("data-estado")).toBe("previa");
	});
});
