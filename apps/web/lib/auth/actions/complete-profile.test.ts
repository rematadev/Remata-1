import { afterEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
	createServerSupabaseClient: createClientMock,
}));

import { completeProfile } from "./complete-profile";

type Respuesta = { data: unknown; error: { message: string; code?: string } | null };

// supabase-js implements rpc as a class method that reads this.rest.
class ClienteFalso {
	llamadasRpc: unknown[][] = [];
	llamadasUpsert: unknown[][] = [];
	errorRpc: { message: string; code?: string } | null = null;
	errorUpsert: { message: string; code?: string } | null = null;
	perfilExistente: { id: string; es_vendedor: boolean; nombre_usuario: string | null } | null =
		null;

	constructor(private readonly metadata: Record<string, unknown> | undefined = undefined) {}

	auth = {
		getUser: () =>
			Promise.resolve({
				data: {
					user: {
						id: "carla-1",
						phone: "59171111111",
						...(this.metadata ? { user_metadata: this.metadata } : {}),
					},
				},
				error: null,
			}),
	};
	rest = {
		rpc: (...args: unknown[]): Promise<Respuesta> => {
			this.llamadasRpc.push(args);
			return Promise.resolve({ data: this.errorRpc ? null : [], error: this.errorRpc });
		},
	};
	rpc(fn: string, args: object) {
		return this.rest.rpc(fn, args);
	}
	schema() {
		return {
			from: () => ({
				select: () => ({
					eq: () => ({
						maybeSingle: (): Promise<Respuesta> =>
							Promise.resolve({ data: this.perfilExistente, error: null }),
					}),
				}),
				upsert: (...args: unknown[]): Promise<Respuesta> => {
					this.llamadasUpsert.push(args);
					return Promise.resolve({ data: null, error: this.errorUpsert });
				},
			}),
		};
	}
}

function formularioVendedor(): FormData {
	const datos = new FormData();
	datos.set("fullName", "Carla Vendedora");
	datos.set("phone", "59171111111");
	datos.set("isSeller", "on");
	datos.set("storeSlug", "carla-tienda");
	return datos;
}

function formularioComprador(): FormData {
	const datos = new FormData();
	datos.set("fullName", "Carla Compradora");
	datos.set("phone", "71111111");
	return datos;
}

const estadoInicial = {
	status: "idle",
	message: null,
	fieldErrors: {},
	redirectTo: null,
} as const;

afterEach(() => {
	createClientMock.mockReset();
});

describe("completeProfile (seller)", () => {
	it("calls complete_vendedor_onboarding keeping the client's this and succeeds", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioVendedor());

		expect(cliente.llamadasRpc).toEqual([
			[
				"complete_vendedor_onboarding",
				{
					p_nombre_completo: "Carla Vendedora",
					p_telefono: "71111111",
					p_store_slug: "carla-tienda",
				},
			],
		]);
		expect(estado.status).toBe("success");
		expect(estado.message).toBe(
			"Tu perfil vendedor y tu tienda quedaron listos en una sola operación.",
		);
	});

	it("persists the signup username from user_metadata through p_nombre_usuario", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_v" });
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioVendedor());

		expect(cliente.llamadasRpc).toEqual([
			[
				"complete_vendedor_onboarding",
				{
					p_nombre_completo: "Carla Vendedora",
					p_telefono: "71111111",
					p_store_slug: "carla-tienda",
					p_nombre_usuario: "carla_v",
				},
			],
		]);
		expect(estado.status).toBe("success");
	});

	it("maps a username conflict to the username field, not the slug", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_v" });
		cliente.errorRpc = { message: "Ese usuario ya está en uso.", code: "23505" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioVendedor());

		expect(estado).toEqual({
			status: "error",
			message: "Alguien eligió ese usuario antes que vos. Elegí otro para seguir.",
			fieldErrors: { nombreUsuario: ["Ese usuario ya está en uso. Elegí otro."] },
			redirectTo: null,
		});
	});

	it("still maps a store slug conflict to the slug field", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_v" });
		cliente.errorRpc = {
			message: 'duplicate key value violates unique constraint "tiendas_slug_key"',
			code: "23505",
		};
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioVendedor());

		expect(estado.fieldErrors).toEqual({
			storeSlug: ["Ese nombre ya no está disponible. Elige otro para seguir."],
		});
	});
});

describe("completeProfile (buyer)", () => {
	it("persists the signup username from user_metadata in the profile upsert", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_c" });
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(cliente.llamadasUpsert).toEqual([
			[
				{
					id: "carla-1",
					telefono: "71111111",
					nombre_completo: "Carla Compradora",
					es_vendedor: false,
					nombre_usuario: "carla_c",
				},
				{ onConflict: "id" },
			],
		]);
		expect(estado.status).toBe("success");
		expect(estado.message).toBe("Tu cuenta ya quedó lista para entrar a Remata.");
	});

	it("uses the username chosen in the form when the signup one was taken", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_c" });
		createClientMock.mockResolvedValue(cliente);

		const datos = formularioComprador();
		datos.set("nombreUsuario", " Carla_Otra ");
		await completeProfile(estadoInicial, datos);

		expect(cliente.llamadasUpsert[0]?.[0]).toMatchObject({ nombre_usuario: "carla_otra" });
	});

	it("rejects an invalid chosen username without saving", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_c" });
		createClientMock.mockResolvedValue(cliente);

		const datos = formularioComprador();
		datos.set("nombreUsuario", "a b");
		const estado = await completeProfile(estadoInicial, datos);

		expect(cliente.llamadasUpsert).toEqual([]);
		expect(estado.status).toBe("error");
		expect(estado.fieldErrors).toEqual({
			nombreUsuario: [
				"El usuario tiene que tener entre 3 y 20 caracteres: letras minúsculas, números o guion bajo.",
			],
		});
	});

	it("maps a username unique violation to the username field", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_c" });
		cliente.errorUpsert = {
			message: 'duplicate key value violates unique constraint "usuarios_nombre_usuario_key"',
			code: "23505",
		};
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(estado).toEqual({
			status: "error",
			message: "Alguien eligió ese usuario antes que vos. Elegí otro para seguir.",
			fieldErrors: { nombreUsuario: ["Ese usuario ya está en uso. Elegí otro."] },
			redirectTo: null,
		});
	});

	it("does not send a username when the profile already has one", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_c" });
		cliente.perfilExistente = { id: "carla-1", es_vendedor: false, nombre_usuario: "carla_vieja" };
		createClientMock.mockResolvedValue(cliente);

		await completeProfile(estadoInicial, formularioComprador());

		expect(cliente.llamadasUpsert).toEqual([
			[
				{
					id: "carla-1",
					telefono: "71111111",
					nombre_completo: "Carla Compradora",
					es_vendedor: false,
				},
				{ onConflict: "id" },
			],
		]);
	});

	it("keeps the previous upsert shape for accounts without a username", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(cliente.llamadasUpsert).toEqual([
			[
				{
					id: "carla-1",
					telefono: "71111111",
					nombre_completo: "Carla Compradora",
					es_vendedor: false,
				},
				{ onConflict: "id" },
			],
		]);
		expect(estado.status).toBe("success");
	});
});
