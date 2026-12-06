import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ContrasenaField, ErroresCampo } from "./contrasena-field";

afterEach(() => {
	cleanup();
});

function checklist() {
	const lista = screen.getByRole("list", { name: "Requisitos de la contraseña" });
	return within(lista)
		.getAllByRole("listitem")
		.map((item) => [item.textContent, item.getAttribute("data-cumple")]);
}

describe("ContrasenaField", () => {
	it("renders a password input with every rule unmet at first", () => {
		render(<ContrasenaField id="p" name="password" label="Contraseña" placeholder="x" />);

		const input = screen.getByLabelText("Contraseña");
		expect(input.getAttribute("type")).toBe("password");
		expect(input.getAttribute("name")).toBe("password");
		expect(input.getAttribute("autocomplete")).toBe("new-password");
		expect(checklist()).toEqual([
			["8 caracteres o más", "false"],
			["Una letra mayúscula", "false"],
			["Una letra minúscula", "false"],
			["Un número", "false"],
			["Un símbolo (# ! @ -)", "false"],
		]);
	});

	it("updates the checklist live while typing", () => {
		render(<ContrasenaField id="p" name="password" label="Contraseña" placeholder="x" />);
		const input = screen.getByLabelText("Contraseña");

		fireEvent.change(input, { target: { value: "remata2" } });
		expect(checklist()).toEqual([
			["8 caracteres o más", "false"],
			["Una letra mayúscula", "false"],
			["Una letra minúscula", "true"],
			["Un número", "true"],
			["Un símbolo (# ! @ -)", "false"],
		]);

		fireEvent.change(input, { target: { value: "Remata#2026" } });
		expect(checklist().every(([, cumple]) => cumple === "true")).toBe(true);
	});

	it("lists every server error under the field", () => {
		render(
			<ContrasenaField
				id="p"
				name="password"
				label="Contraseña"
				placeholder="x"
				errors={["Agregá al menos una letra mayúscula.", "Agregá al menos un número."]}
			/>,
		);

		const input = screen.getByLabelText("Contraseña");
		expect(input.getAttribute("aria-invalid")).toBe("true");
		const errores = document.getElementById("p-error");
		expect(input.getAttribute("aria-describedby")).toContain("p-error");
		expect(within(errores as HTMLElement).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
			"Agregá al menos una letra mayúscula.",
			"Agregá al menos un número.",
		]);
	});

	it("can render without the checklist (confirmation field)", () => {
		render(
			<ContrasenaField id="c" name="confirmarPassword" label="Confirmar" placeholder="x" sinChecklist />,
		);

		expect(screen.queryByRole("list", { name: "Requisitos de la contraseña" })).toBeNull();
	});
});

describe("ErroresCampo", () => {
	it("renders nothing without errors", () => {
		const { container } = render(<ErroresCampo id="e" />);
		expect(container.innerHTML).toBe("");
	});
});
