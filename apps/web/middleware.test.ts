// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const { createServerClientMock } = vi.hoisted(() => ({ createServerClientMock: vi.fn() }));

vi.mock("@supabase/ssr", () => ({ createServerClient: createServerClientMock }));
vi.mock("@/lib/supabase/shared", () => ({
	SUPABASE_URL: "http://127.0.0.1:54321",
	SUPABASE_ANON_KEY: "anon",
	hasSupabaseEnv: () => true,
}));

import { middleware } from "./middleware";

class ClienteFalso {
	consultas: unknown[] = [];
	usuario: { id: string } | null = { id: "user-1" };
	perfil: { nombre_usuario: string | null } | null = { nombre_usuario: null };

	auth = {
		getUser: () => Promise.resolve({ data: { user: this.usuario }, error: null }),
	};

	schema() {
		return this;
	}

	from(tabla: string) {
		return {
			select: (columnas: string) => ({
				eq: (columna: string, valor: string) => ({
					maybeSingle: () => {
						this.consultas.push([tabla, columnas, columna, valor]);
						return Promise.resolve({ data: this.perfil, error: null });
					},
				}),
			}),
		};
	}
}

function preparar() {
	const cliente = new ClienteFalso();
	createServerClientMock.mockReturnValue(cliente);
	return cliente;
}

function pedir(ruta: string) {
	return middleware(new NextRequest(new URL(ruta, "http://localhost:3000")));
}

afterEach(() => {
	createServerClientMock.mockReset();
});

describe("middleware gate for accounts without a username", () => {
	it("sends a signed-in user without nombre_usuario on a protected route to crear-acceso", async () => {
		const cliente = preparar();

		const respuesta = await pedir("/mis-ordenes/abc?tab=ganadas");

		expect(respuesta.status).toBe(307);
		expect(respuesta.headers.get("location")).toBe(
			"http://localhost:3000/auth/crear-acceso?redirect=%2Fmis-ordenes%2Fabc%3Ftab%3Dganadas",
		);
		expect(cliente.consultas).toEqual([["usuarios", "nombre_usuario", "id", "user-1"]]);
	});

	it("lets a user with a username through the protected route", async () => {
		const cliente = preparar();
		cliente.perfil = { nombre_usuario: "diego_scz" };

		const respuesta = await pedir("/perfil");

		expect(respuesta.headers.get("location")).toBeNull();
		expect(respuesta.status).toBe(200);
	});

	it("keeps today's behavior for a signed-in user without a usuarios row", async () => {
		const cliente = preparar();
		cliente.perfil = null;

		const respuesta = await pedir("/perfil");

		expect(respuesta.headers.get("location")).toBeNull();
	});

	it.each(["/auth", "/auth/crear-acceso", "/auth/celular", "/auth/completar-perfil", "/", "/subastas", "/subastas/abc", "/tiendas/mi-tienda"])(
		"never gates or queries the profile on %s",
		async (ruta) => {
			const cliente = preparar();

			const respuesta = await pedir(ruta);

			expect(respuesta.headers.get("location")).toBeNull();
			expect(cliente.consultas).toEqual([]);
		},
	);

	it("still sends a visitor without a session to /auth with the redirect", async () => {
		const cliente = preparar();
		cliente.usuario = null;

		const respuesta = await pedir("/perfil");

		expect(respuesta.headers.get("location")).toBe("http://localhost:3000/auth?redirect=%2Fperfil");
		expect(cliente.consultas).toEqual([]);
	});
});
