import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { llamar } = vi.hoisted(() => ({ llamar: vi.fn() }));
vi.mock('@/lib/entrega/rpc', () => ({ llamar }));

import { WhatsApp } from './whatsapp';

const montar = () => render(<WhatsApp ordenId="o1" nombre="Valeria" producto="Mesa & silla" />);
const enlace = () => screen.findByRole('link', { name: 'Escribirle por WhatsApp' });

beforeEach(() => { llamar.mockResolvedValue({ ok: true, data: { telefono: '59171234567' } }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

describe('WhatsApp', () => {
  it('arma un enlace real con el producto y avisa que se ve el número propio', async () => {
    const consola = vi.spyOn(console, 'log');
    montar();
    const a = await enlace();
    const url = new URL(a.getAttribute('href')!);
    expect(url.origin + url.pathname).toBe('https://wa.me/59171234567');
    expect(url.searchParams.get('text')).toBe('Hola Valeria, te escribo por “Mesa & silla” de Remata.');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText('Valeria también ve tu número.')).toBeTruthy();
    expect(llamar).toHaveBeenCalledWith('contacto_orden', { p_orden_id: 'o1' });
    expect(consola).not.toHaveBeenCalled();
  });

  it('sin entrega habilitada no muestra nada', async () => {
    llamar.mockResolvedValue({ ok: false, codigo: 'NO_DISPONIBLE', mensaje: 'x' });
    const { container } = montar();
    await vi.waitFor(() => expect(container.textContent).toBe(''));
  });

  it('sin teléfono lo dice corto', async () => {
    llamar.mockResolvedValue({ ok: false, codigo: 'SIN_TELEFONO', mensaje: 'x' });
    montar();
    expect(await screen.findByText('Valeria no tiene un número para escribirle.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('con un corte deja reintentar', async () => {
    llamar.mockResolvedValueOnce({ ok: false, codigo: null, mensaje: 'Revisá tu conexión.' });
    montar();
    expect(await screen.findByText('Revisá tu conexión.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await enlace()).toBeTruthy();
  });
});
