import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IniciarSesionActionState } from "@/lib/auth/actions/iniciar-sesion-state";
import type { verificarLoginSms as verificarLoginSmsAction } from "@/lib/auth/actions/verificar-login-sms";
import { LoginForm } from "../login-form";
import { enviarDosVeces } from "../probar-envio.test-util";

const { push, iniciarSesion, verificarLoginSms } = vi.hoisted(() => ({
	push: vi.fn(),
	iniciarSesion: vi.fn<(previous: IniciarSesionActionState, data: FormData) => Promise<IniciarSesionActionState>>(),
	verificarLoginSms: vi.fn<typeof verificarLoginSmsAction>(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/auth/actions/iniciar-sesion", () => ({ iniciarSesion }));
vi.mock("@/lib/auth/actions/verificar-login-sms", () => ({ verificarLoginSms }));

import Page from "./page";

function mostrarLoginSms() {
	render(<Page />);
}

function ingresarConPassword() {
	fireEvent.change(screen.getByLabelText("Usuario"), { target: { value: "usuario_demo" } });
	fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "PasswordDemo1!" } });
	fireEvent.click(screen.getByRole("button", { name: "Ingresar" }));
}

function enviarCodigo() {
	fireEvent.change(screen.getByLabelText("Código de verificación"), { target: { value: "012345" } });
	fireEvent.click(screen.getByRole("button", { name: "Verificar código" }));
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("/auth: preferencias del equipo y de la sesión", () => {
	it.each([
		[false, false],
		[true, false],
		[false, true],
		[true, true],
	])("envía recordar=%s y mantener=%s por separado y conserva solo las preferencias tras un error", async (recordar, mantener) => {
		iniciarSesion.mockResolvedValue({
			status: "error", message: "Usuario o contraseña incorrectos.", nextStepHref: null, usuario: "usuario_demo",
		});
		render(<LoginForm />);

		const equipo = screen.getByRole("checkbox", { name: "Recordar este equipo por 30 días" });
		const sesion = screen.getByRole("checkbox", { name: "Mantener sesión iniciada" });
		expect(equipo).not.toBeChecked();
		expect(sesion).not.toBeChecked();
		expect(equipo).toHaveAccessibleDescription(/código SMS.*equipos personales/i);
		expect(sesion).toHaveAccessibleDescription(/cerrar el navegador.*equipos personales/i);
		if (recordar) fireEvent.click(equipo);
		if (mantener) fireEvent.click(sesion);
		ingresarConPassword();

		expect(await screen.findByRole("alert")).toHaveTextContent("Usuario o contraseña incorrectos.");
		expect(iniciarSesion).toHaveBeenCalledTimes(1);
		const data = iniciarSesion.mock.calls[0][1];
		expect(data.getAll("recordar")).toEqual(recordar ? ["on"] : []);
		expect(data.getAll("mantener")).toEqual(mantener ? ["on"] : []);
		expect(equipo).toHaveProperty("checked", recordar);
		expect(sesion).toHaveProperty("checked", mantener);
		expect(screen.getByLabelText("Usuario")).toHaveValue("usuario_demo");
		expect(screen.getByLabelText("Contraseña")).toHaveValue("");
		expect(push).not.toHaveBeenCalled();
	});

	it.each(["/auth/login-sms", "/publicar"])("sigue el paso indicado por el servidor: %s", async (nextStepHref) => {
		iniciarSesion.mockResolvedValue({ status: "success", message: null, nextStepHref, usuario: "usuario_demo" });
		render(<LoginForm redirect="/publicar" />);
		ingresarConPassword();
		await waitFor(() => expect(push).toHaveBeenCalledExactlyOnceWith(nextStepHref));
		expect(iniciarSesion.mock.calls[0][1].get("redirect")).toBe("/publicar");
		expect(verificarLoginSms).not.toHaveBeenCalled();
	});
});

describe("/auth/login-sms: confirmación", () => {
	it("requiere seis dígitos y, tras validarlos, navega al destino del servidor sin reenviar datos del login", async () => {
		verificarLoginSms.mockResolvedValue({ status: "success", message: null, nextStepHref: "/publicar", usuario: "" });
		mostrarLoginSms();
		expect(screen.getByRole("heading", { name: "Ingresá el código" })).toBeVisible();
		const codigo = screen.getByRole("textbox", { name: "Código de verificación" });
		expect(codigo).toBeRequired();
		expect(codigo).toHaveAttribute("autocomplete", "one-time-code");
		expect(codigo).toHaveAttribute("inputmode", "numeric");
		for (const valor of ["", "12345", "12345a"]) {
			fireEvent.change(codigo, { target: { value: valor } });
			expect(codigo).toBeInvalid();
			fireEvent.click(screen.getByRole("button", { name: "Verificar código" }));
		}
		expect(verificarLoginSms).not.toHaveBeenCalled();
		expect(push).not.toHaveBeenCalled();

		enviarCodigo();
		await waitFor(() => expect(push).toHaveBeenCalledExactlyOnceWith("/publicar"));
		expect(verificarLoginSms).toHaveBeenCalledTimes(1);
		expect([...verificarLoginSms.mock.calls[0][1].entries()]).toEqual([["code", "012345"]]);
	});

	it("waits for the user to continue to the exact password-change destination after the deferral notice", async () => {
		const nextStepHref = "/auth/actualizar-contrasena?redirect=%2Fmis-ordenes%3Ftab%3Dganadas%26pagina%3D2";
		const message = "Este equipo todavía no quedó recordado. Después de actualizar tu contraseña, en tu próximo inicio de sesión volvé a marcar «Recordar este equipo por 30 días» y verificá el código SMS otra vez.";
		verificarLoginSms.mockResolvedValue({ status: "success", nextStepHref, message, usuario: "", equipoDiferido: true });
		mostrarLoginSms();
		enviarCodigo();

		const titulo = await screen.findByRole("heading", { name: "Actualizá tu contraseña" });
		expect(titulo).toBeVisible();
		expect(titulo).toHaveFocus();
		expect(titulo).toHaveAccessibleDescription(message);
		expect(screen.getByText(message)).toBeVisible();
		expect(screen.queryByRole("button", { name: "Verificar código" })).not.toBeInTheDocument();
		expect(push).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Continuar para cambiar la contraseña" }));
		expect(push).toHaveBeenCalledExactlyOnceWith(nextStepHref);
	});

	it("un segundo toque mientras verifica no manda el código dos veces", async () => {
		mostrarLoginSms();
		fireEvent.change(screen.getByLabelText("Código de verificación"), { target: { value: "012345" } });
		const enviado = await enviarDosVeces(verificarLoginSms, "Verificar código", "Verificando", {
			status: "error", message: "Código incorrecto.", nextStepHref: null, usuario: "",
		});
		expect(enviado).toEqual([["code", "012345"]]);
	});

	it.each(["Código incorrecto.", "El código venció."])("anuncia %s, no navega y ofrece volver a ingresar con contraseña", async (message) => {
		verificarLoginSms.mockResolvedValue({ status: "error", message, nextStepHref: null, usuario: "" });
		mostrarLoginSms();
		enviarCodigo();

		expect(await screen.findByRole("alert")).toHaveTextContent(message);
		expect(screen.getByLabelText("Código de verificación")).toHaveValue("");
		expect(screen.getByRole("link", { name: "Volver a ingresar con contraseña" })).toHaveAttribute("href", "/auth");
		expect(push).not.toHaveBeenCalled();
	});
});
