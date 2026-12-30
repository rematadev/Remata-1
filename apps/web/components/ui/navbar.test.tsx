import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrentUserLookup, UserProfile } from "@/lib/types/auth";

const { getCurrentUserMock, rutaActual, signOutMock } = vi.hoisted(() => ({
	getCurrentUserMock: vi.fn(),
	rutaActual: { valor: "/" },
	signOutMock: vi.fn(async () => {}),
}));

vi.mock("next/navigation", () => ({ usePathname: () => rutaActual.valor }));
vi.mock("@/lib/auth/queries/get-current-user", () => ({ getCurrentUser: getCurrentUserMock }));
vi.mock("@/lib/auth/actions/sign-out", () => ({ signOut: signOutMock }));

import { Navbar } from "./navbar";

const PERFIL_SIN_TIENDA: UserProfile = {
	id: "user-1",
	phone: "71234567",
	fullName: "Diego Suárez",
	nombre: "Diego",
	apellido: "Suárez",
	email: "diego@example.com",
	ciudad: null,
	zona: null,
	mostrarTelefono: false,
	storeSlug: null,
};

function sesion(perfil: UserProfile): CurrentUserLookup {
	return {
		status: "authenticated",
		message: null,
		user: { id: perfil.id, phone: "71234567", profile: perfil },
	};
}

function hrefs(contenedor: HTMLElement) {
	return Array.from(contenedor.querySelectorAll("a")).map((a) => a.getAttribute("href"));
}

afterEach(() => {
	cleanup();
	getCurrentUserMock.mockReset();
	signOutMock.mockClear();
	rutaActual.valor = "/";
});

function secciones(contenedor: HTMLElement) {
	const header = contenedor.querySelector<HTMLElement>("[data-navbar]");
	const bottomNav = contenedor.querySelector<HTMLElement>("[data-bottomnav]");
	if (!header || !bottomNav) throw new Error("navbar not found");
	return { header, bottomNav };
}

describe("Navbar", () => {
	it("opens the profile actions from the avatar and dismisses them without changing other navigation", async () => {
		getCurrentUserMock.mockResolvedValue(sesion(PERFIL_SIN_TIENDA));
		const navbar = await Navbar();
		const { container, rerender } = render(navbar);
		const { header } = secciones(container);
		const superior = within(header);
		const avatar = superior.getByRole("button", { name: "Mi perfil" });
		const verPerfil = () => superior.getByRole("link", { name: "Ver Perfil" });
		const cerrarSesion = () => superior.getByRole("button", { name: "Cerrá sesión" });
		const comprobarCerrado = () => {
			expect(avatar).toHaveAttribute("aria-expanded", "false");
			expect(superior.queryByRole("link", { name: "Ver Perfil" })).not.toBeInTheDocument();
			expect(superior.queryByRole("button", { name: "Cerrá sesión" })).not.toBeInTheDocument();
		};

		expect(avatar).toHaveTextContent("D");
		comprobarCerrado();
		fireEvent.click(avatar);
		expect(avatar).toHaveAttribute("aria-expanded", "true");
		expect(verPerfil()).toHaveAttribute("href", "/perfil");
		expect(verPerfil()).toHaveFocus();
		expect(cerrarSesion()).toHaveAttribute("type", "submit");
		expect(signOutMock).not.toHaveBeenCalled();

		fireEvent.keyDown(verPerfil(), { key: "Escape" });
		comprobarCerrado();
		expect(avatar).toHaveFocus();

		const inicio = superior.getByRole("link", { name: "Remata" });
		fireEvent.click(avatar);
		fireEvent.pointerDown(inicio);
		comprobarCerrado();

		fireEvent.click(avatar);
		act(() => inicio.focus());
		comprobarCerrado();
		expect(inicio).toHaveFocus();

		fireEvent.click(avatar);
		rutaActual.valor = "/subastas";
		rerender(await Navbar());
		comprobarCerrado();

		fireEvent.click(avatar);
		const prevenirNavegacion = (evento: MouseEvent) => evento.preventDefault();
		document.addEventListener("click", prevenirNavegacion, { once: true });
		fireEvent.click(verPerfil());
		comprobarCerrado();
		expect(signOutMock).not.toHaveBeenCalled();

		fireEvent.click(avatar);
		fireEvent.click(cerrarSesion());
		await waitFor(() => expect(signOutMock).toHaveBeenCalledTimes(1));
		comprobarCerrado();
	});

	it("shows Mis publicaciones, Mis pujas and Publicar to a signed-in user without a store", async () => {
		getCurrentUserMock.mockResolvedValue(sesion(PERFIL_SIN_TIENDA));

		const { container } = render(await Navbar());

		const header = container.querySelector<HTMLElement>("[data-navbar]");
		if (!header) throw new Error("navbar not found");
		expect(within(header).getByRole("link", { name: "Mis publicaciones" }).getAttribute("href")).toBe(
			"/mis-subastas",
		);
		expect(within(header).getByRole("link", { name: "Mis pujas" }).getAttribute("href")).toBe(
			"/mis-ordenes",
		);
		expect(within(header).queryByText("Mis subastas")).toBeNull();
		expect(within(header).queryByText("Mis órdenes")).toBeNull();
		expect(within(header).getByRole("link", { name: "+ Publicar" }).getAttribute("href")).toBe("/publicar");
		expect(within(header).getByRole("link", { name: "Transmitir en vivo" }).getAttribute("href")).toBe(
			"/lives/estudio",
		);

		const bottomNav = container.querySelector<HTMLElement>("[data-bottomnav]");
		if (!bottomNav) throw new Error("bottom nav not found");
		expect(within(bottomNav).getByRole("link", { name: "Publicar" }).getAttribute("href")).toBe("/publicar");
	});

	it("shows Mi tienda to every signed-in user, with or without a store", async () => {
		for (const storeSlug of [null, "diego-shop"]) {
			getCurrentUserMock.mockResolvedValue(sesion({ ...PERFIL_SIN_TIENDA, storeSlug }));

			const { container } = render(await Navbar());
			const { header, bottomNav } = secciones(container);

			expect(within(header).getByRole("link", { name: "Mi tienda" }).getAttribute("href")).toBe(
				"/tienda/editar",
			);
			expect(within(bottomNav).getByRole("link", { name: "Mi tienda" }).getAttribute("href")).toBe(
				"/tienda/editar",
			);
			// The existing tabs stay.
			expect(within(bottomNav).getAllByRole("link").map((a) => a.textContent)).toEqual([
				"Inicio",
				"Subastas",
				"Lives",
				"Publicar",
				"Mi tienda",
				"Pujas",
				"Perfil",
			]);
			cleanup();
		}
	});

	it("marks Mi tienda as current on /tienda/editar and /vender only", async () => {
		for (const [ruta, activa] of [
			["/tienda/editar", true],
			["/vender", true],
			["/tiendas/diego-shop", false],
			["/subastas", false],
		] as const) {
			rutaActual.valor = ruta;
			getCurrentUserMock.mockResolvedValue(sesion(PERFIL_SIN_TIENDA));

			const { container } = render(await Navbar());
			const { header, bottomNav } = secciones(container);
			const esperado = activa ? "page" : null;

			expect(within(header).getByRole("link", { name: "Mi tienda" }).getAttribute("aria-current")).toBe(
				esperado,
			);
			expect(
				within(bottomNav).getByRole("link", { name: "Mi tienda" }).getAttribute("aria-current"),
			).toBe(esperado);
			cleanup();
		}
	});

	it("keeps Publicar and Mis publicaciones hidden for a visitor", async () => {
		getCurrentUserMock.mockResolvedValue({ status: "anonymous", user: null, message: null });

		const { container } = render(await Navbar());

		expect(hrefs(container)).not.toContain("/publicar");
		expect(hrefs(container)).not.toContain("/lives/estudio");
		expect(hrefs(container)).not.toContain("/mis-subastas");
		expect(hrefs(container)).not.toContain("/tienda/editar");
		expect(container.textContent).not.toContain("Mi tienda");
		const header = container.querySelector<HTMLElement>("[data-navbar]");
		if (!header) throw new Error("navbar not found");
		expect(within(header).getByRole("link", { name: "Ingresar" }).getAttribute("href")).toBe("/auth");
	});

	it("links to Lives from both navbars for signed-in users and visitors", async () => {
		for (const usuario of [sesion(PERFIL_SIN_TIENDA), { status: "anonymous", user: null, message: null }]) {
			getCurrentUserMock.mockResolvedValue(usuario);

			const { container } = render(await Navbar());
			const { header, bottomNav } = secciones(container);

			expect(within(header).getByRole("link", { name: "Lives" }).getAttribute("href")).toBe("/lives");
			expect(within(bottomNav).getByRole("link", { name: "Lives" }).getAttribute("href")).toBe("/lives");
			cleanup();
		}
	});
});
