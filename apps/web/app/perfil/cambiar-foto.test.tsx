import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { refresh, prepararPerfil, upload, remove, update, select } = vi.hoisted(() => ({
	refresh: vi.fn(), prepararPerfil: vi.fn(), upload: vi.fn(), remove: vi.fn(), update: vi.fn(), select: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/lives/carga-rapida/imagen", () => ({ prepararPerfil }));
vi.mock("@/lib/supabase/client", () => ({
	createBrowserSupabaseClient: () => ({
		storage: { from: () => ({ upload, remove }) },
		schema: () => ({ from: () => ({ update: (v: unknown) => { update(v); return { eq: () => ({ select }) }; } }) }),
	}),
}));

import { CambiarFoto } from "./cambiar-foto";

const elegir = () => act(async () => {
	fireEvent.change(screen.getByLabelText("Elegir foto de perfil"), { target: { files: [new File(["x"], "yo.png", { type: "image/png" })] } });
});

beforeEach(() => {
	prepararPerfil.mockResolvedValue({ ok: true, foto: new Blob(["x"], { type: "image/jpeg" }) });
	upload.mockResolvedValue({ error: null });
	remove.mockResolvedValue({ error: null });
	select.mockResolvedValue({ data: [{ id: "u1" }], error: null });
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it("sube la foto nueva sin poner el id de la cuenta en la ruta y borra la anterior", async () => {
	render(<CambiarFoto usuarioId="u1" actual="vieja.jpg" />);
	await elegir();
	const ruta = upload.mock.calls[0][0] as string;
	expect(ruta).toMatch(/^[0-9a-f-]{36}\.jpg$/);
	expect(update).toHaveBeenCalledWith({ foto_perfil: ruta });
	expect(remove).toHaveBeenCalledWith(["vieja.jpg"]);
	expect(screen.getByRole("status")).toHaveTextContent("Tu foto quedó guardada.");
	expect(refresh).toHaveBeenCalledTimes(1);
});

it("si no se guarda, conserva la anterior y borra la recién subida", async () => {
	select.mockResolvedValue({ data: null, error: { message: "x" } });
	render(<CambiarFoto usuarioId="u1" actual="vieja.jpg" />);
	await elegir();
	expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
	expect(screen.getByRole("alert")).toHaveTextContent("No pudimos guardar la foto.");
	expect(refresh).not.toHaveBeenCalled();
});

it("avisa si la foto no se puede leer o si llegó al límite", async () => {
	prepararPerfil.mockResolvedValueOnce({ ok: false, error: "No se lee." });
	render(<CambiarFoto usuarioId="u1" actual={null} />);
	expect(screen.queryByRole("button", { name: "Quitar foto" })).toBeNull();
	await elegir();
	expect(screen.getByRole("alert")).toHaveTextContent("No se lee.");
	upload.mockResolvedValueOnce({ error: { message: "Llegaste al límite de 20 fotos en 24 horas." } });
	await elegir();
	expect(screen.getByRole("alert")).toHaveTextContent("Llegaste al límite de 20 fotos en 24 horas.");
	expect(update).not.toHaveBeenCalled();
});

it("quita la foto y borra el archivo", async () => {
	render(<CambiarFoto usuarioId="u1" actual="vieja.jpg" />);
	await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Quitar foto" })); });
	expect(upload).not.toHaveBeenCalled();
	expect(update).toHaveBeenCalledWith({ foto_perfil: null });
	expect(remove).toHaveBeenCalledWith(["vieja.jpg"]);
	expect(screen.getByRole("status")).toHaveTextContent("Quitamos tu foto.");
});

it("con la foto trabada explica por qué y no deja subir", () => {
	render(<CambiarFoto usuarioId="u1" actual={null} bloqueadaHasta="2027-01-08T16:00:00Z" />);
	expect(screen.getByRole("button", { name: "Agregar foto" })).toBeDisabled();
	expect(screen.getByText("Remata quitó tu foto: podés subir otra desde el 8 de enero.")).toBeTruthy();
});

it("traduce el error del candado y borra la recién subida", async () => {
	select.mockResolvedValue({ data: null, error: { message: "x", hint: "FOTO_BLOQUEADA", details: "2027-01-08T16:00:00Z" } });
	render(<CambiarFoto usuarioId="u1" actual={null} />);
	await elegir();
	expect(screen.getByRole("alert")).toHaveTextContent("podés subir otra desde el 8 de enero.");
	expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
});
