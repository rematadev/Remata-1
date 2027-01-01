import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AdminPage from './page';

const mocks = vi.hoisted(() => ({
  niveles: vi.fn(),
  limpiar: vi.fn(),
  despues: vi.fn(),
  pendientes: vi.fn(),
  redirect: vi.fn((ruta: string) => { throw new Error(`redirect ${ruta}`); }),
}));
vi.mock('@/lib/admin/niveles', () => ({ leerNiveles: mocks.niveles }));
vi.mock('@/lib/admin/pendientes', () => ({ leerPendientes: mocks.pendientes }));
vi.mock('@/lib/lives/canales', () => ({ limpiarCanalesFinalizados: mocks.limpiar }));
vi.mock('next/server', () => ({ after: mocks.despues }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('tras cargar para alguien del equipo, limpia los canales de lives finalizados', async () => {
  mocks.niveles.mockResolvedValue(['pagos']);
  await AdminPage();
  expect(mocks.limpiar).not.toHaveBeenCalled();
  expect(mocks.despues).toHaveBeenCalledTimes(1);
  await mocks.despues.mock.calls[0]?.[0]();
  expect(mocks.limpiar).toHaveBeenCalledWith();
});

it('no programa la limpieza para quien no es del equipo', async () => {
  mocks.niveles.mockResolvedValue([]);
  await expect(AdminPage()).rejects.toThrow('redirect /perfil');
  expect(mocks.despues).not.toHaveBeenCalled();
});

it('si no se pueden leer los niveles muestra el error con reintento', async () => {
  mocks.niveles.mockRejectedValue(new Error('x'));
  render(await AdminPage());
  expect(screen.getByRole('alert').textContent).toContain('No pudimos comprobar tu permiso');
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  expect(mocks.despues).not.toHaveBeenCalled();
});

it('muestra los pendientes que devuelve la base', async () => {
  mocks.niveles.mockResolvedValue(['pagos']);
  mocks.pendientes.mockResolvedValue({ identidades: { total: 4, desde: null } });
  render(await AdminPage());
  expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/admin/verificaciones']);
});
