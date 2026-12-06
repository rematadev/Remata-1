import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DatosCuentaFields } from "./datos-cuenta-fields";

afterEach(() => {
	cleanup();
});

function opciones(select: HTMLElement) {
	return Array.from((select as HTMLSelectElement).options).map((opcion) => [opcion.value, opcion.text]);
}

describe("DatosCuentaFields", () => {
	it("renders required Nombre, Apellido and Email plus optional Ciudad and Zona", () => {
		render(<DatosCuentaFields />);

		const nombre = screen.getByLabelText("Nombre") as HTMLInputElement;
		const apellido = screen.getByLabelText("Apellido") as HTMLInputElement;
		const email = screen.getByLabelText("Email") as HTMLInputElement;
		const zona = screen.getByLabelText("Zona (opcional)") as HTMLInputElement;

		expect([nombre.name, nombre.required, nombre.value]).toEqual(["nombre", true, ""]);
		expect([apellido.name, apellido.required]).toEqual(["apellido", true]);
		expect([email.name, email.type, email.required]).toEqual(["email", "email", true]);
		expect([zona.name, zona.required, zona.maxLength]).toEqual(["zona", false, 60]);
	});

	it("lists the cities with an empty choice first and Santa Cruz de la Sierra as the first city", () => {
		render(<DatosCuentaFields />);

		const ciudad = screen.getByLabelText("Ciudad (opcional)") as HTMLSelectElement;

		expect(ciudad.name).toBe("ciudad");
		expect(ciudad.value).toBe("");
		expect(opciones(ciudad)).toEqual([
			["", "Elegí tu ciudad"],
			["Santa Cruz de la Sierra", "Santa Cruz de la Sierra"],
			["La Paz", "La Paz"],
			["El Alto", "El Alto"],
			["Cochabamba", "Cochabamba"],
			["Sucre", "Sucre"],
			["Oruro", "Oruro"],
			["Potosí", "Potosí"],
			["Tarija", "Tarija"],
			["Trinidad", "Trinidad"],
			["Cobija", "Cobija"],
		]);
	});

	it("leaves the phone visibility checkbox unchecked by default", () => {
		render(<DatosCuentaFields />);

		const checkbox = screen.getByLabelText("Mostrar mi celular en mi perfil y tienda") as HTMLInputElement;

		expect([checkbox.type, checkbox.name, checkbox.checked]).toEqual(["checkbox", "mostrarTelefono", false]);
	});

	it("prefills the stored values and keeps edits", () => {
		render(
			<DatosCuentaFields
				valoresIniciales={{
					nombre: "Diego",
					apellido: null,
					email: "diego@example.com",
					ciudad: "Sucre",
					zona: "Centro",
					mostrarTelefono: true,
				}}
			/>,
		);

		expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Diego");
		expect((screen.getByLabelText("Apellido") as HTMLInputElement).value).toBe("");
		expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("diego@example.com");
		expect((screen.getByLabelText("Ciudad (opcional)") as HTMLSelectElement).value).toBe("Sucre");
		expect((screen.getByLabelText("Zona (opcional)") as HTMLInputElement).value).toBe("Centro");
		expect((screen.getByLabelText("Mostrar mi celular en mi perfil y tienda") as HTMLInputElement).checked).toBe(true);

		const apellido = screen.getByLabelText("Apellido") as HTMLInputElement;
		fireEvent.change(apellido, { target: { value: "Suárez" } });
		expect(apellido.value).toBe("Suárez");
	});

	it("shows the field errors next to each field", () => {
		render(
			<DatosCuentaFields
				fieldErrors={{
					nombre: ["Ingresá tu nombre."],
					email: ["Ese email ya está en uso."],
					ciudad: ["Elegí una ciudad de la lista."],
				}}
			/>,
		);

		expect(screen.getByText("Ingresá tu nombre.")).toBeTruthy();
		expect(screen.getByText("Ese email ya está en uso.")).toBeTruthy();
		expect(screen.getByText("Elegí una ciudad de la lista.")).toBeTruthy();
		expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");
		expect(screen.getByLabelText("Apellido").getAttribute("aria-invalid")).toBe("false");
	});
});
