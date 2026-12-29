import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CompleteProfileForm } from './complete-profile-form';

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useActionState: () => [{}, () => undefined, true],
}));
vi.mock('@/lib/auth/actions/complete-profile', () => ({ completeProfile: vi.fn() }));

const { leerAlta } = vi.hoisted(() => ({ leerAlta: vi.fn<() => Promise<{ estado: string; datosPendientes?: boolean }>>(async () => ({ estado: 'sin-sesion' })) }));
vi.mock('@/lib/auth/alta', () => ({
  leerAlta,
  rutaAlta: (path: string, destino?: string) => destino ? `${path}?redirect=${encodeURIComponent(destino)}` : path,
}));
import CompletarPerfilPage from './page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: (destination: string) => { throw new Error(destination); },
}));
vi.mock('@/lib/auth/queries/get-current-user', () => ({
  getCurrentUser: async () => ({ status: 'authenticated', user: { profile: {} } }),
}));
vi.mock('@/lib/auth/queries/get-nombre-usuario-registro', () => ({
  getNombreUsuarioRegistro: vi.fn(),
}));
it.each([[false, 'Creando tu cuenta...'], [true, 'Guardando...']])(
  'shows the correct pending label with restricted setup = %s', (altaRestringida, etiqueta) => {
    expect(renderToStaticMarkup(<CompleteProfileForm phone="71111111" altaRestringida={altaRestringida} />))
      .toContain(`>${etiqueta}</button>`);
  },
);

it('routes a verified account with complete details to credential setup instead of the destination', async () => {
  leerAlta.mockResolvedValueOnce({ estado: 'ok', datosPendientes: false });
  await expect(CompletarPerfilPage({ searchParams: Promise.resolve({ redirect: '/publicar' }) }))
    .rejects.toThrow('/auth/crear-acceso?redirect=%2Fpublicar');
});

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
