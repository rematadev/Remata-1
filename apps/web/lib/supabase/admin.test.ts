// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

async function cargarAdmin() {
	vi.resetModules();
	return import("./admin");
}

beforeEach(() => {
	vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "false");
	vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
	vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");
	createClientMock.mockReturnValue({ cliente: "admin" });
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	createClientMock.mockReset();
});

describe("createAdminSupabaseClient", () => {
	it("creates a non-persistent client with the service role key", async () => {
		const { createAdminSupabaseClient } = await cargarAdmin();

		expect(createAdminSupabaseClient()).toEqual({ cliente: "admin" });
		expect(createClientMock).toHaveBeenCalledWith("http://127.0.0.1:54321", "service-role-key", {
			auth: { persistSession: false, autoRefreshToken: false },
		});
	});

	it("returns null without the service role key", async () => {
		vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
		const { createAdminSupabaseClient } = await cargarAdmin();

		expect(createAdminSupabaseClient()).toBeNull();
		expect(createClientMock).not.toHaveBeenCalled();
	});

	it("returns null without the project URL", async () => {
		vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
		const { createAdminSupabaseClient } = await cargarAdmin();

		expect(createAdminSupabaseClient()).toBeNull();
		expect(createClientMock).not.toHaveBeenCalled();
	});

	it("returns null in mock mode", async () => {
		vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "true");
		const { createAdminSupabaseClient } = await cargarAdmin();

		expect(createAdminSupabaseClient()).toBeNull();
		expect(createClientMock).not.toHaveBeenCalled();
	});

	it("refuses to load in a browser context", async () => {
		vi.stubGlobal("window", {});

		await expect(cargarAdmin()).rejects.toThrow(
			"lib/supabase/admin solo puede usarse en el servidor.",
		);
		expect(createClientMock).not.toHaveBeenCalled();
	});
});
