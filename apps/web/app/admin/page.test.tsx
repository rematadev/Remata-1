import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AdminPage from './page';

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  limpiar: vi.fn(),
  despues: vi.fn(),
  redirect: vi.fn(() => { throw new Error('redirect'); }),
}));
vi.mock('@/lib/admin/consultas', () => ({ consultasAdmin: mocks.admin }));
vi.mock('@/lib/lives/canales', () => ({ limpiarCanalesFinalizados: mocks.limpiar }));
vi.mock('next/server', () => ({ after: mocks.despues }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));

const vacio = async () => ({ data: [], error: null });
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('tras cargar para un admin, limpia los canales de lives finalizados', async () => {
  mocks.admin.mockResolvedValue({ cuentas: vacio, historial: vacio, cierres: async () => ({ data: { ok: true, cierres: [] }, error: null }), tags: async () => ({ data: { ok: true, lives: [] }, error: null }) });
  await AdminPage({ searchParams: Promise.resolve({}) });
  expect(mocks.limpiar).not.toHaveBeenCalled();
  expect(mocks.despues).toHaveBeenCalledTimes(1);
  await mocks.despues.mock.calls[0]?.[0]();
  expect(mocks.limpiar).toHaveBeenCalledWith();
});

it('no programa la limpieza para quien no es admin', async () => {
  mocks.admin.mockResolvedValue(null);
  await expect(AdminPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('redirect');
  expect(mocks.despues).not.toHaveBeenCalled();
});

it.each([
  ['la base falla', { data: null, error: { message: 'x' } }],
  ['la base rechaza', { data: { ok: false }, error: null }],
])('avisa si no se pueden leer los cierres: %s', async (_, respuesta) => {
  mocks.admin.mockResolvedValue({ cuentas: vacio, historial: vacio, cierres: async () => respuesta, tags: async () => ({ data: { ok: true, lives: [] }, error: null }) });
  render(await AdminPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText('No pudimos cargar los cierres con falla.')).toBeTruthy();
});
