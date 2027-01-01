import { beforeEach, expect, it, vi } from 'vitest';
import EquipoPage from './page';

const mocks = vi.hoisted(() => ({
  niveles: vi.fn(), admin: vi.fn(), equipo: vi.fn(),
  redirect: vi.fn((ruta: string) => { throw new Error(`redirect ${ruta}`); }),
}));
vi.mock('@/lib/admin/niveles', () => ({ leerNiveles: mocks.niveles }));
vi.mock('@/lib/admin/consultas', () => ({ consultasAdmin: mocks.admin }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'u1' } }) }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.mockResolvedValue({ equipo: mocks.equipo });
  mocks.equipo.mockResolvedValue({ data: { ok: true, equipo: [] }, error: null });
});

it.each([['moderador'], ['pagos']])('%s no pide el equipo', async (nivel) => {
  mocks.niveles.mockResolvedValue([nivel]);
  await expect(EquipoPage()).rejects.toThrow(/^redirect \/admin$/);
  expect(mocks.equipo).not.toHaveBeenCalled();
});

it('el Dueño ve el equipo', async () => {
  mocks.niveles.mockResolvedValue(['dueno']);
  await expect(EquipoPage()).resolves.toBeTruthy();
  expect(mocks.equipo).toHaveBeenCalled();
});
