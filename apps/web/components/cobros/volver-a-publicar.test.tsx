import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const { accion, push, refresh } = vi.hoisted(() => ({ accion: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock('@/lib/evidencia/fuente', () => ({ evidenciaDelNavegador: () => ({ accion }) }));

import { VolverAPublicar } from './volver-a-publicar';

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const tocar = () => {
  render(<VolverAPublicar ordenId="o1" republicadoId={null} />);
  fireEvent.click(screen.getByRole('button', { name: 'Volver a publicar' }));
};

it('republica y va a Mis publicaciones', async () => {
  accion.mockResolvedValue({ ok: true, data: {} });
  tocar();
  await waitFor(() => expect(push).toHaveBeenCalledWith('/mis-subastas'));
  expect(accion).toHaveBeenCalledWith('republicar_devuelto', { p_orden_id: 'o1' });
});

it('muestra el error de la base y no navega', async () => {
  accion.mockResolvedValue({ ok: false, codigo: 'YA_REPUBLICADO', error: 'Ya lo volviste a publicar.' });
  tocar();
  expect((await screen.findByRole('alert')).textContent).toBe('Ya lo volviste a publicar.');
  expect(push).not.toHaveBeenCalled();
});
