import { afterEach, describe, expect, it, vi } from 'vitest';

const { crear, redirect } = vi.hoisted(() => ({
	crear: vi.fn(),
	redirect: vi.fn((a: string) => { throw new Error(`NEXT_REDIRECT ${a}`); }),
}));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: crear }));
vi.mock('next/navigation', () => ({ redirect }));

import { pagosActivos, vendedorDeCobros } from './servidor';

function cliente({ activos = true as unknown, usuario = { id: 'u1', phone_confirmed_at: 'x' } as object | null } = {}) {
	return {
		rpc: vi.fn().mockResolvedValue({ data: activos, error: null }),
		auth: { getUser: async () => ({ data: { user: usuario } }) },
		schema: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { nombre_usuario: 'ana', nombre_completo: 'Ana Paz' }, error: null }) }) }) }) }),
	};
}
afterEach(() => vi.clearAllMocks());

describe('cobros en el servidor', () => {
	it('los pagos están activos solo si la base dice true', async () => {
		crear.mockResolvedValue(cliente());
		await expect(pagosActivos()).resolves.toBe(true);
		for (const activos of [false, null]) {
			crear.mockResolvedValue(cliente({ activos }));
			await expect(pagosActivos()).resolves.toBe(false);
		}
		crear.mockResolvedValue(null);
		await expect(pagosActivos()).resolves.toBe(false);
		crear.mockResolvedValue({ rpc: vi.fn().mockRejectedValue(new Error('red')) });
		await expect(pagosActivos()).resolves.toBe(false);
	});

	it('las pantallas del QR piden sesión y pagos prendidos', async () => {
		crear.mockResolvedValue(cliente({ usuario: null }));
		await expect(vendedorDeCobros()).rejects.toThrow('NEXT_REDIRECT /auth?redirect=/perfil');
		crear.mockResolvedValue(cliente({ activos: false }));
		await expect(vendedorDeCobros()).rejects.toThrow('NEXT_REDIRECT /perfil');
		crear.mockResolvedValue(cliente({ usuario: { id: 'u1', phone_confirmed_at: null } }));
		await expect(vendedorDeCobros()).resolves.toEqual({ usuarioId: 'u1', usuario: 'ana', nombre: 'Ana Paz', verificado: false });
	});
});
