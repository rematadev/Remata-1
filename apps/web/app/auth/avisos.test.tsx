import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./login-form', () => ({ LoginForm: () => null }));
vi.mock('./phone-form', () => ({ PhoneForm: () => null }));

import AuthPage from './page';
import AuthCelularPage from './celular/page';

afterEach(cleanup);

describe('avisos después del alta', () => {
  it('shows that the access was created on /auth', async () => {
    render(await AuthPage({ searchParams: Promise.resolve({ aviso: 'acceso-creado' }) }));
    expect(screen.getByRole('status').textContent).toBe('Listo, ya podés entrar con tu usuario y contraseña.');
  });

  it.each([
    ['usuario-tomado', 'Otra persona acaba de tomar ese usuario. Pedí un código nuevo para elegir otro.'],
    ['usuario-pendiente', 'No pudimos guardar tu usuario. Pedí un código nuevo para terminar. Si ya creaste tu acceso, entrá con tu usuario y contraseña.'],
  ])('explains %s where the new code is requested', async (aviso, texto) => {
    render(await AuthCelularPage({ searchParams: Promise.resolve({ aviso }) }));
    expect(screen.getByRole('alert').textContent).toBe(texto);
  });

  it.each(['Llamá al 700', 'toString', undefined])('never shows text taken from the URL (%s)', async (aviso) => {
    render(await AuthPage({ searchParams: Promise.resolve({ aviso }) }));
    render(await AuthCelularPage({ searchParams: Promise.resolve({ aviso }) }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
