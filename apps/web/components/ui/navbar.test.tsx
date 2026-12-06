import { cleanup, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrentUserLookup, UserProfile } from "@/lib/types/auth";

const { getCurrentUserMock } = vi.hoisted(() => ({ getCurrentUserMock: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/auth/queries/get-current-user", () => ({ getCurrentUser: getCurrentUserMock }));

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
});

describe("Navbar", () => {
	it("shows Mis subastas and Publicar to a signed-in user without a store", async () => {
		getCurrentUserMock.mockResolvedValue(sesion(PERFIL_SIN_TIENDA));

		const { container } = render(await Navbar());

		const header = container.querySelector<HTMLElement>("[data-navbar]");
		if (!header) throw new Error("navbar not found");
		expect(within(header).getByRole("link", { name: "Mis subastas" }).getAttribute("href")).toBe(
			"/mis-subastas",
		);
		expect(within(header).getByRole("link", { name: "+ Publicar" }).getAttribute("href")).toBe("/publicar");

		const bottomNav = container.querySelector<HTMLElement>("[data-bottomnav]");
		if (!bottomNav) throw new Error("bottom nav not found");
		expect(within(bottomNav).getByRole("link", { name: "Publicar" }).getAttribute("href")).toBe("/publicar");
		expect(hrefs(bottomNav)).not.toContain("/tienda/editar");
	});

	it("keeps Publicar and Mis subastas hidden for a visitor", async () => {
		getCurrentUserMock.mockResolvedValue({ status: "anonymous", user: null, message: null });

		const { container } = render(await Navbar());

		expect(hrefs(container)).not.toContain("/publicar");
		expect(hrefs(container)).not.toContain("/mis-subastas");
		const header = container.querySelector<HTMLElement>("[data-navbar]");
		if (!header) throw new Error("navbar not found");
		expect(within(header).getByRole("link", { name: "Ingresar" }).getAttribute("href")).toBe("/auth");
	});
});
