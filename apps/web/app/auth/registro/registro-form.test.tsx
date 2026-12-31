import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/auth/actions/registrar-cuenta", () => ({ registrarCuenta: vi.fn() }));
vi.mock("@/lib/auth/actions/check-nombre-usuario", () => ({ checkNombreUsuarioDisponible: vi.fn() }));

import { checkNombreUsuarioDisponible } from "@/lib/auth/actions/check-nombre-usuario";
import { registrarCuenta } from "@/lib/auth/actions/registrar-cuenta";
import { enviarDosVeces, escribir } from "../probar-envio.test-util";
import { RegistroForm } from "./registro-form";

afterEach(cleanup);

describe("RegistroForm: envío", () => {
	it("sends the signup once and shows the failure", async () => {
		vi.mocked(checkNombreUsuarioDisponible).mockResolvedValue({ status: "idle", message: null, nombreUsuario: "" });
		render(<RegistroForm redirect="/publicar" />);
		escribir("Nombre de usuario", "diego_scz");
		escribir("Celular", "72222299");
		escribir("Contraseña", "Remata#2026");
		escribir("Confirmar contraseña", "Remata#2026");

		const mandado = await enviarDosVeces(vi.mocked(registrarCuenta), "Crear cuenta", "Creando tu cuenta...", {
			status: "error",
			message: "No pudimos crear tu cuenta.",
			fieldErrors: {},
			nextStepHref: null,
			values: { nombreUsuario: "diego_scz", phone: "72222299" },
		});

		expect(mandado).toEqual([
			["redirect", "/publicar"],
			["nombreUsuario", "diego_scz"],
			["phone", "72222299"],
			["password", "Remata#2026"],
			["confirmarPassword", "Remata#2026"],
		]);
		expect(screen.getByText("No pudimos crear tu cuenta.")).toBeTruthy();
		expect(screen.getByLabelText("Celular")).toHaveValue("72222299");
	});
});
