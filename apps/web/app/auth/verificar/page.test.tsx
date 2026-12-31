import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AuthVerificarPage from './page';

vi.mock('./verify-otp-form', () => ({ VerifyOtpForm: () => <form aria-label="código" /> }));

afterEach(cleanup);

async function abrir(params: Record<string, string>) {
  render(await AuthVerificarPage({ searchParams: Promise.resolve({ phone: '72222299', ...params }) }));
  return screen.getByRole('main').textContent;
}

describe('/auth/verificar', () => {
  it('al llegar al límite no dice que envió un código y deja escribir uno anterior', async () => {
    const texto = await abrir({ modo: 'registro', envio: 'limite' });
    expect(texto).toContain('Pediste muchos códigos seguidos y no te mandamos uno nuevo.');
    expect(texto).toContain('Si no, esperá unos minutos y volvé a ingresar.');
    expect(texto).not.toContain('Enviamos un SMS');
    expect(screen.getByRole('form', { name: 'código' })).toBeTruthy();
  });

  it('en el registro normal dice que envió el SMS', async () => {
    const texto = await abrir({ modo: 'registro' });
    expect(texto).toContain('Enviamos un SMS al +591');
    expect(texto).not.toContain('muchos códigos');
  });

  it('en /auth/celular responde igual aunque la dirección diga que hubo límite', async () => {
    const texto = await abrir({ envio: 'limite' });
    expect(texto).toContain('Si recibiste un SMS al +591');
    expect(texto).toContain('Si no llega, esperá unos minutos antes de pedir otro.');
    expect(texto).not.toContain('muchos códigos');
  });
});
