import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PerfilPage from './page';

const leer = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), redirect: vi.fn() }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({
  getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'u1', phone: '71234567', profile: { fullName: 'Ana Paz', nombre: 'Ana', apellido: 'Paz', storeSlug: null } } }),
}));
vi.mock('@/lib/auth/actions/actualizar-datos-cuenta', () => ({ actualizarDatosCuenta: vi.fn() }));
vi.mock('@/lib/auth/actions/sign-out', () => ({ signOut: vi.fn() }));
vi.mock('@/lib/cobros/servidor', () => ({ pagosActivos: async () => false, tieneCobros: async () => false }));
vi.mock('@/lib/verificacion/servidor', () => ({ miVerificacion: async () => null }));
vi.mock('@/lib/admin/niveles', () => ({ leerNiveles: leer }));

beforeEach(() => { leer.mockReset(); });
afterEach(cleanup);
const enlace = () => screen.queryByRole('link', { name: /Panel de Remata/ });

it.each(['dueno', 'moderador', 'pagos'])('%s ve el enlace al panel', async (nivel) => {
  leer.mockResolvedValue([nivel]);
  render(await PerfilPage());
  expect(enlace()?.getAttribute('href')).toBe('/admin');
});

it('sin niveles no aparece', async () => {
  leer.mockResolvedValue([]);
  render(await PerfilPage());
  expect(enlace()).toBeNull();
});

it('si no se pudo leer no aparece y el perfil sigue', async () => {
  leer.mockRejectedValue(new Error('x'));
  render(await PerfilPage());
  expect(enlace()).toBeNull();
  expect(screen.getByRole('region', { name: 'Mis datos' })).toBeTruthy();
});
