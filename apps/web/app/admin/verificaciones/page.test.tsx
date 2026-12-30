import { beforeEach, expect, it, vi } from 'vitest';
import VerificacionesPage from './page';

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  redirect: vi.fn((ruta: string) => { throw new Error(`redirect ${ruta}`); }),
}));
vi.mock('@/lib/admin/consultas', () => ({ consultasAdmin: mocks.admin }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/components/admin/panel-verificaciones', () => ({ PanelVerificaciones: () => null }));

beforeEach(() => vi.clearAllMocks());

it('quien no es administrador recibe lo mismo que en /admin', async () => {
  mocks.admin.mockResolvedValue(null);
  await expect(VerificacionesPage()).rejects.toThrow('redirect /perfil');
});

it('el administrador ve el panel', async () => {
  mocks.admin.mockResolvedValue({});
  await expect(VerificacionesPage()).resolves.toBeTruthy();
  expect(mocks.redirect).not.toHaveBeenCalled();
});
