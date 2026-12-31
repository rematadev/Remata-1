import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, type Mock } from "vitest";

/** Sends the form, clicks again while pending and returns exactly what the action received. */
export async function enviarDosVeces<T>(
	accion: Mock<(previous: T, data: FormData) => Promise<T>>,
	boton: string,
	mientras: string,
	respuesta: T,
) {
	let responder = () => {};
	accion.mockReset();
	accion.mockImplementation(async () => respuesta);
	accion.mockReturnValueOnce(new Promise<T>((resolve) => { responder = () => resolve(respuesta); }));
	const enviar = screen.getByRole("button", { name: boton });

	fireEvent.click(enviar);
	await waitFor(() => expect(enviar).toHaveTextContent(mientras));
	expect(enviar).toBeDisabled();
	fireEvent.click(enviar);

	// A queued second send would only reach the action after the first one answers.
	await act(async () => responder());
	await waitFor(() => expect(enviar).toHaveTextContent(boton));
	expect(accion).toHaveBeenCalledTimes(1);
	return [...accion.mock.calls[0][1].entries()];
}

export function escribir(etiqueta: string, valor: string) {
	fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
}
