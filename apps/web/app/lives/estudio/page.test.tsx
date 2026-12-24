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
    ['no_verificado', /Verificá tu cuenta/, 'Completar verificación'],
    ['restringida', /Tu cuenta está suspendida/, 'Volver a los lives'],
    ['error', /No pudimos revisar tu cuenta/, 'Volver a los lives'],
  ])('explica el caso %s sin montar el estudio', async (tipo, mensaje, enlace) => {
    await abrir({ tipo });
    expect(screen.getByText(mensaje)).toBeInTheDocument();
    const href = tipo === 'restringida' || tipo === 'error' ? '/lives' : '/auth?redirect=%2Flives%2Festudio';
    expect(screen.getByRole('link', { name: enlace })).toHaveAttribute('href', href);
    expect(screen.queryByText(/estudio de/)).toBeNull();
  });
});
