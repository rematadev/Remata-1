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

type Perfil = {
	nombre_usuario: string | null;
	nombre: string | null;
	apellido: string | null;
	email: string | null;
	debe_cambiar_contrasena: boolean;
};

const COMPLETO: Perfil = {
	nombre_usuario: "diego_scz",
	nombre: "Diego",
	apellido: "Suárez",
	email: "diego@example.com",
	debe_cambiar_contrasena: false,
};

const COLUMNAS = "nombre_usuario, nombre, apellido, email, debe_cambiar_contrasena";

class ClienteFalso {
	consultas: unknown[] = [];
	rpcs: string[] = [];
	restriccion: { data: boolean | null; error: Error | null } = { data: true, error: null };
	usuario: { id: string } | null = { id: "user-1" };
	perfil: Perfil | null = { ...COMPLETO, nombre_usuario: null };

	auth = {
		getUser: () => Promise.resolve({ data: { user: this.usuario }, error: null }),
	};

	rpc(nombre: string) {
		this.rpcs.push(nombre);
		return Promise.resolve(this.restriccion);
	}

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
		expect(cliente.consultas).toEqual([["usuarios", COLUMNAS, "id", "user-1"]]);
	});

	it("lets a user with a username through the protected route", async () => {
		const cliente = preparar();
		cliente.perfil = { ...COMPLETO };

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

	it.each(["/auth", "/auth/crear-acceso", "/auth/celular", "/auth/completar-perfil", "/auth/completar-datos", "/", "/subastas", "/subastas/abc", "/tiendas/mi-tienda"])(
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

	it("sends a user with a username but missing account data to completar-datos", async () => {
		const cliente = preparar();
		cliente.perfil = { ...COMPLETO, apellido: null };

		const respuesta = await pedir("/publicar?modo=subasta");

		expect(respuesta.status).toBe(307);
		expect(respuesta.headers.get("location")).toBe(
			"http://localhost:3000/auth/completar-datos?redirect=%2Fpublicar%3Fmodo%3Dsubasta",
		);
		expect(cliente.consultas).toEqual([["usuarios", COLUMNAS, "id", "user-1"]]);
	});

	it.each([
		["nombre", { ...COMPLETO, nombre: null }],
		["email", { ...COMPLETO, email: null }],
		["all three", { ...COMPLETO, nombre: null, apellido: null, email: null }],
	])("gates a profile missing %s", async (_caso, perfil) => {
		const cliente = preparar();
		cliente.perfil = perfil;

		const respuesta = await pedir("/vender");

		expect(respuesta.headers.get("location")).toBe(
			"http://localhost:3000/auth/completar-datos?redirect=%2Fvender",
		);
	});

	it("sends a user missing both the username and the data to crear-acceso first", async () => {
		const cliente = preparar();
		cliente.perfil = { ...COMPLETO, nombre_usuario: null, nombre: null, apellido: null, email: null };

		const respuesta = await pedir("/perfil");

		expect(respuesta.headers.get("location")).toBe(
			"http://localhost:3000/auth/crear-acceso?redirect=%2Fperfil",
		);
		expect(cliente.consultas).toHaveLength(1);
	});

	it("sends a flagged user on a protected route to actualizar-contrasena with one query", async () => {
		const cliente = preparar();
		cliente.perfil = { ...COMPLETO, debe_cambiar_contrasena: true };

		const respuesta = await pedir("/mis-ordenes/abc?tab=ganadas");

		expect(respuesta.status).toBe(307);
		expect(respuesta.headers.get("location")).toBe(
			"http://localhost:3000/auth/actualizar-contrasena?redirect=%2Fmis-ordenes%2Fabc%3Ftab%3Dganadas",
		);
		expect(cliente.consultas).toEqual([["usuarios", COLUMNAS, "id", "user-1"]]);
	});

	it("sends a flagged user to actualizar-contrasena before crear-acceso and completar-datos", async () => {
		const cliente = preparar();
		cliente.perfil = {
			nombre_usuario: null,
			nombre: null,
			apellido: null,
			email: null,
			debe_cambiar_contrasena: true,
		};

		const respuesta = await pedir("/perfil");

		expect(respuesta.headers.get("location")).toBe(
			"http://localhost:3000/auth/actualizar-contrasena?redirect=%2Fperfil",
		);
	});

	it.each(["/auth", "/auth/actualizar-contrasena", "/auth/actualizar-contrasena?redirect=%2Fperfil", "/subastas", "/subastas/abc"])(
		"never gates a flagged user on %s (no loop)",
		async (ruta) => {
			const cliente = preparar();
			cliente.perfil = { ...COMPLETO, debe_cambiar_contrasena: true };

			const respuesta = await pedir(ruta);

			expect(respuesta.headers.get("location")).toBeNull();
			expect(cliente.consultas).toEqual([]);
		},
	);

	it("does not gate public routes for a profile missing data", async () => {
		const cliente = preparar();
		cliente.perfil = { ...COMPLETO, email: null };

		const respuesta = await pedir("/subastas/abc");

		expect(respuesta.headers.get("location")).toBeNull();
		expect(cliente.consultas).toEqual([]);
	});
});


describe("middleware account restriction", () => {
	it("returns a private 403 before any profile lookup or account redirect for a suspended session", async () => {
		const cliente = preparar();
		cliente.restriccion = { data: false, error: null };
		cliente.perfil = { ...COMPLETO, debe_cambiar_contrasena: true, nombre_usuario: null };

		const respuesta = await pedir("/mis-ordenes/abc?tab=ganadas");

		expect(respuesta.status).toBe(403);
		expect(respuesta.headers.get("cache-control")).toBe("private, no-store");
		expect(respuesta.headers.get("location")).toBeNull();
		expect(respuesta.headers.get("x-middleware-next")).toBeNull();
		expect(await respuesta.text()).toBe("Tu cuenta está suspendida.");
		expect(cliente.rpcs).toEqual(["mi_cuenta_remata_habilitada"]);
		expect(cliente.consultas).toEqual([]);
	});

	it("fails closed without treating a service error as suspension or onboarding", async () => {
		const cliente = preparar();
		cliente.restriccion = { data: null, error: new Error("unavailable") };

		const respuesta = await pedir("/publicar");

		expect(respuesta.status).toBe(503);
		expect(respuesta.headers.get("cache-control")).toBe("private, no-store");
		expect(respuesta.headers.get("location")).toBeNull();
		expect(respuesta.headers.get("x-middleware-next")).toBeNull();
		expect(await respuesta.text()).toBe("No pudimos verificar tu cuenta. Intentá de nuevo.");
		expect(cliente.rpcs).toEqual(["mi_cuenta_remata_habilitada"]);
		expect(cliente.consultas).toEqual([]);
	});

	it("preserves anonymous routes without attempting a private account lookup", async () => {
		const cliente = preparar();
		cliente.restriccion = { data: false, error: null };

		const respuesta = await pedir("/subastas");

		expect(respuesta.status).toBe(200);
		expect(respuesta.headers.get("x-middleware-next")).toBe("1");
		expect(cliente.rpcs).toEqual([]);
		expect(cliente.consultas).toEqual([]);
	});
});
