import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EstudioPage from './page';

const acceso = vi.hoisted(() => ({ accesoEstudio: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/lives/estudio/acceso', () => acceso);
vi.mock('@/components/lives/estudio/estudio', () => ({
  Estudio: ({ userId }: { userId: string | null }) => <p>estudio de {userId}</p>,
}));

afterEach(cleanup);

async function abrir(valor: object) {
  acceso.accesoEstudio.mockResolvedValue(valor);
  render(await EstudioPage());
}

describe('/lives/estudio', () => {
  it('abre el estudio para una cuenta verificada', async () => {
    await abrir({ tipo: 'listo', userId: 'u1' });
    expect(screen.getByText('estudio de u1')).toBeInTheDocument();
  });

  it.each([
    ['sin_sesion', /Iniciá sesión para transmitir/, 'Iniciar sesión'],
    ['sin_celular', /Verificá tu celular/, 'Completar verificación'],
    ['sin_perfil', /Completá tu perfil/, 'Completar perfil'],
    ['restringida', /Remata frenó tu cuenta/, 'Ver el motivo'],
    ['error', /No pudimos revisar tu cuenta/, 'Volver a los lives'],
  ])('explica el caso %s sin montar el estudio', async (tipo, mensaje, enlace) => {
    await abrir({ tipo });
    expect(screen.getByText(mensaje)).toBeInTheDocument();
    const paso = { sin_celular: '/auth', sin_perfil: '/auth/completar-perfil', sin_sesion: '/auth' }[tipo];
    const href = paso ? `${paso}?redirect=%2Flives%2Festudio` : tipo === 'restringida' ? '/auth/cuenta-restringida' : '/lives';
    expect(screen.getByRole('link', { name: enlace })).toHaveAttribute('href', href);
    expect(screen.queryByText(/estudio de/)).toBeNull();
  });
});
