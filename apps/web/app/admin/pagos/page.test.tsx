import { beforeEach, expect, it, vi } from 'vitest';
import PagosPage from './page';

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  redirect: vi.fn((ruta: string) => { throw new Error(`redirect ${ruta}`); }),
}));
vi.mock('@/lib/admin/consultas', () => ({ consultasAdmin: mocks.admin }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/components/admin/panel-pagos', () => ({ PanelPagos: () => null }));

beforeEach(() => vi.clearAllMocks());

it('quien no es administrador recibe lo mismo que en /admin', async () => {
  mocks.admin.mockResolvedValue(null);
  await expect(PagosPage()).rejects.toThrow('redirect /perfil');
});

it('el administrador ve el panel', async () => {
  mocks.admin.mockResolvedValue({});
  await expect(PagosPage()).resolves.toBeTruthy();
  expect(mocks.redirect).not.toHaveBeenCalled();
});

it('un fallo al comprobar el permiso no muestra el panel', async () => {
  mocks.admin.mockRejectedValue(new Error('No pudimos comprobar el permiso de administración.'));
  await expect(PagosPage()).rejects.toThrow('permiso');
});
