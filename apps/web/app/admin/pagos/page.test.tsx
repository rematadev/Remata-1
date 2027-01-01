import { beforeEach, expect, it, vi } from 'vitest';
import PagosPage from './page';

const mocks = vi.hoisted(() => ({
  niveles: vi.fn(),
  redirect: vi.fn((ruta: string) => { throw new Error(`redirect ${ruta}`); }),
}));
vi.mock('@/lib/admin/niveles', () => ({ leerNiveles: mocks.niveles }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/components/admin/panel-pagos', () => ({ PanelPagos: () => null }));

beforeEach(() => vi.clearAllMocks());

it('quien no es del equipo recibe lo mismo que en /admin', async () => {
  mocks.niveles.mockResolvedValue([]);
  await expect(PagosPage()).rejects.toThrow('redirect /perfil');
});

it('quien modera vuelve al inicio del panel', async () => {
  mocks.niveles.mockResolvedValue(['moderador']);
  await expect(PagosPage()).rejects.toThrow(/^redirect \/admin$/);
});

it.each(['pagos', 'dueno'])('%s ve el panel', async (nivel) => {
  mocks.niveles.mockResolvedValue([nivel]);
  await expect(PagosPage()).resolves.toBeTruthy();
  expect(mocks.redirect).not.toHaveBeenCalled();
});
