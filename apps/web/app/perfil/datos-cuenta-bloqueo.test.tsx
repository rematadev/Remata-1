import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mensajeBloqueo } from "@/lib/auth/datos-cuenta-errores";

vi.mock("@/lib/auth/actions/actualizar-datos-cuenta", () => ({ actualizarDatosCuenta: vi.fn() }));

import { DatosCuentaSection } from "./datos-cuenta-section";

afterEach(cleanup);

const DATOS = { nombre: "Ana", apellido: "Paz", email: "a@b.com", ciudad: null, zona: null, mostrarTelefono: false };

it("con el nombre trabado lo deja de solo lectura y explica por qué", () => {
	render(<DatosCuentaSection datos={DATOS} verificacion="verificada" nombreBloqueadoHasta="2027-01-08T16:00:00Z" />);
	fireEvent.click(screen.getByRole("button", { name: "Editar" }));
	expect(screen.getByLabelText("Nombre")).toHaveAttribute("readonly");
	expect(screen.getByLabelText("Apellido")).toHaveAttribute("readonly");
	expect(screen.getByLabelText("Email")).not.toHaveAttribute("readonly");
	expect(screen.getByText("Remata corrigió tu nombre: podés cambiarlo desde el 8 de enero.")).toBeTruthy();
	expect(screen.queryByText(/perdés el “Verificado”/)).toBeNull();
});

it("traduce solo los errores del candado", () => {
	expect(mensajeBloqueo({ hint: "NOMBRE_BLOQUEADO", details: "2027-01-08T16:00:00Z" })).toContain("desde el 8 de enero.");
	expect(mensajeBloqueo({ hint: "OTRA" })).toBeNull();
	expect(mensajeBloqueo({})).toBeNull();
});
