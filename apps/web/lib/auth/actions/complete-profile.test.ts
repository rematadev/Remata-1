import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: vi.fn() }));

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

function formularioComprador(): FormData {
	const datos = new FormData();
	datos.set("nombre", "Carla");
	datos.set("apellido", "Compradora");
	datos.set("email", "carla.c@example.com");
	datos.set("ciudad", "");
	datos.set("zona", "");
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

describe("completeProfile without seller role", () => {
	it("ignores isSeller/storeSlug, saves the own row and never calls the onboarding RPC", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_v" });
		createClientMock.mockResolvedValue(cliente);

		const datos = formularioComprador();
		datos.set("isSeller", "on");
		datos.set("storeSlug", "carla-tienda");
		const estado = await completeProfile(estadoInicial, datos);

		expect(cliente.llamadasRpc).toEqual([]);
		expect(cliente.llamadasUpsert).toEqual([
			[
				{
					id: "carla-1",
					telefono: "71111111",
					nombre_completo: "Carla Compradora",
					nombre: "Carla",
					apellido: "Compradora",
					email: "carla.c@example.com",
					ciudad: null,
					zona: null,
					mostrar_telefono: false,
					nombre_usuario: "carla_v",
				},
				{ onConflict: "id" },
			],
		]);
		expect(estado.status).toBe("success");
		expect(estado.message).toBe("Tu cuenta ya quedó lista para entrar a Remata.");
		expect(estado.fieldErrors).toEqual({});
	});

	it("never writes es_vendedor, even for an existing account that had it", async () => {
		const cliente = new ClienteFalso();
		cliente.perfilExistente = { id: "carla-1", es_vendedor: true, nombre_usuario: "carla_vieja" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(cliente.llamadasRpc).toEqual([]);
		expect(cliente.llamadasUpsert[0]?.[0]).not.toHaveProperty("es_vendedor");
		expect(estado.message).toBe("Tu perfil quedó actualizado y listo para entrar a Remata.");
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
					nombre: "Carla",
					apellido: "Compradora",
					email: "carla.c@example.com",
					ciudad: null,
					zona: null,
					mostrar_telefono: false,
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
					nombre: "Carla",
					apellido: "Compradora",
					email: "carla.c@example.com",
					ciudad: null,
					zona: null,
					mostrar_telefono: false,
				},
				{ onConflict: "id" },
			],
		]);
	});

	it("keeps the legacy profile shape and goes to create credentials before the destination", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(cliente.llamadasUpsert).toEqual([
			[
				{
					id: "carla-1",
					telefono: "71111111",
					nombre_completo: "Carla Compradora",
					nombre: "Carla",
					apellido: "Compradora",
					email: "carla.c@example.com",
					ciudad: null,
					zona: null,
					mostrar_telefono: false,
				},
				{ onConflict: "id" },
			],
		]);
		expect(estado.status).toBe("success");
		expect(estado.redirectTo).toBe("/auth/crear-acceso?redirect=%2Fsubastas");
	});
});

describe("completeProfile account data errors", () => {
	const revisar = (fieldErrors: Record<string, string[]>) => ({
		status: "error",
		message: "Revisá los datos marcados.",
		fieldErrors,
		redirectTo: null,
	});

	it("returns the schema messages for missing data without saving", async () => {
		const cliente = new ClienteFalso();
		createClientMock.mockResolvedValue(cliente);

		const datos = formularioComprador();
		datos.set("nombre", "");
		datos.set("apellido", " ");
		datos.set("email", "carla");
		datos.set("ciudad", "Santa Cruz");
		const estado = await completeProfile(estadoInicial, datos);

		expect(cliente.llamadasUpsert).toEqual([]);
		expect(cliente.llamadasRpc).toEqual([]);
		expect(estado).toEqual({
			status: "error",
			message: "Hay datos que necesitan revisión antes de crear tu cuenta.",
			fieldErrors: {
				nombre: ["Ingresá tu nombre."],
				apellido: ["Ingresá tu apellido."],
				email: ["Ingresá un email válido."],
				ciudad: ["Elegí una ciudad de la lista."],
			},
			redirectTo: null,
		});
	});

	it("maps 'Ese email ya está en uso.' from the upsert to the email field", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_v" });
		cliente.errorUpsert = { message: "Ese email ya está en uso.", code: "23505" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(estado).toEqual(revisar({ email: ["Ese email ya está en uso."] }));
	});

	it("maps a raw usuarios_email_key violation from the buyer upsert to the email field", async () => {
		const cliente = new ClienteFalso({ nombre_usuario: "carla_c" });
		cliente.errorUpsert = {
			message: 'duplicate key value violates unique constraint "usuarios_email_key"',
			code: "23505",
		};
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(estado).toEqual(revisar({ email: ["Ese email ya está en uso."] }));
	});

	it("maps the invalid-city message from the upsert to the ciudad field", async () => {
		const cliente = new ClienteFalso();
		cliente.errorUpsert = { message: "Elegí una ciudad de la lista.", code: "23514" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(estado).toEqual(revisar({ ciudad: ["Elegí una ciudad de la lista."] }));
	});

	it("maps a raw usuarios_ciudad_chk violation from the buyer upsert to the ciudad field", async () => {
		const cliente = new ClienteFalso();
		cliente.errorUpsert = {
			message: 'new row for relation "usuarios" violates check constraint "usuarios_ciudad_chk"',
			code: "23514",
		};
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(estado).toEqual(revisar({ ciudad: ["Elegí una ciudad de la lista."] }));
	});

	it.each([
		["Revisá tu nombre.", { nombre: ["Tu nombre tiene que tener entre 2 y 40 letras (podés usar espacios, apóstrofo o guion)."] }],
		["Revisá tu apellido.", { apellido: ["Tu apellido tiene que tener entre 2 y 40 letras (podés usar espacios, apóstrofo o guion)."] }],
		["Ingresá un email válido.", { email: ["Ingresá un email válido."] }],
		["La zona puede tener hasta 60 caracteres.", { zona: ["La zona puede tener hasta 60 caracteres."] }],
	])("maps the upsert message %j to its field", async (mensaje, fieldErrors) => {
		const cliente = new ClienteFalso();
		cliente.errorUpsert = { message: mensaje, code: "23514" };
		createClientMock.mockResolvedValue(cliente);

		const estado = await completeProfile(estadoInicial, formularioComprador());

		expect(estado).toEqual(revisar(fieldErrors));
	});
});
