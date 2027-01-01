import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AdminLayout from './layout';

const mocks = vi.hoisted(() => ({
  niveles: vi.fn(),
  redirect: vi.fn((ruta: string) => { throw new Error(`redirect ${ruta}`); }),
}));
vi.mock('@/lib/admin/niveles', () => ({ leerNiveles: mocks.niveles }));
vi.mock('@/lib/admin/pendientes', async (original) => ({
  ...await original<typeof import('@/lib/admin/pendientes')>(), leerPendientes: async () => null,
}));
vi.mock('@/lib/auth/queries/get-current-user', () => ({
  getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'u1', profile: { fullName: 'Ana Paz' } } }),
}));
vi.mock('next/navigation', () => ({
  redirect: mocks.redirect, usePathname: () => '/admin', useRouter: () => ({ refresh: vi.fn() }),
}));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);
const pagina = () => AdminLayout({ children: <p>contenido</p> });

it('muestra el menú y la página', async () => {
  mocks.niveles.mockResolvedValue(['dueno']);
  render(await pagina());
  expect(screen.getByRole('navigation', { name: 'Menú del panel' })).toBeTruthy();
  expect(screen.getByText('contenido')).toBeTruthy();
});

it('sin niveles manda al perfil', async () => {
  mocks.niveles.mockResolvedValue([]);
  await expect(pagina()).rejects.toThrow('redirect /perfil');
});

it('si no se pueden leer no muestra la página', async () => {
  mocks.niveles.mockRejectedValue(new Error('x'));
  render(await pagina());
  expect(screen.queryByText('contenido')).toBeNull();
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
});
