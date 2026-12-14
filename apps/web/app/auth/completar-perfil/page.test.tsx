import { describe, expect, it, vi } from 'vitest';
import CompletarPerfilPage from './page';

vi.mock('next/navigation', () => ({
  redirect: (destination: string) => { throw new Error(destination); },
}));
vi.mock('@/lib/auth/queries/get-current-user', () => ({
  getCurrentUser: async () => ({ status: 'authenticated', user: { profile: {} } }),
}));
vi.mock('@/lib/auth/queries/get-nombre-usuario-registro', () => ({
  getNombreUsuarioRegistro: vi.fn(),
}));
vi.mock('./complete-profile-form', () => ({ CompleteProfileForm: () => null }));

describe('/auth/completar-perfil with an existing profile', () => {
  it.each([
    ['/mis-ordenes?tab=ganadas', '/mis-ordenes?tab=ganadas'],
    [undefined, '/subastas'],
    ['/subastas/no-permitida', '/subastas'],
  ])('redirects %j to %s', async (redirect, expected) => {
    await expect(CompletarPerfilPage({
      searchParams: Promise.resolve({ redirect }),
    })).rejects.toThrow(new Error(expected));
  });
});
