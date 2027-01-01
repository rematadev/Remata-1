import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TagsLives } from './tags-lives';

const mocks = vi.hoisted(() => ({ ejecutar: vi.fn(), refrescar: vi.fn() }));
vi.mock('@/lib/moderacion/acciones', () => ({ ejecutar: mocks.ejecutar }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refrescar }) }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const LIVES = [{ live_id: 'l1', titulo: 'Ropa', vendedor: 'Ana', tags: [{ clave: 'iphon', tag: 'iPhone' }] }];
const boton = () => screen.getByRole('button', { name: 'Quitar el tag iPhone del live Ropa' });

describe('tags de lives en administración', () => {
  const escribir = () => fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Engaña ' } });
  const confirmar = () => act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Sí, quitar' })));

  it('pide confirmación y motivo antes de quitar', async () => {
    mocks.ejecutar.mockResolvedValue({ ok: true, data: {} });
    render(<TagsLives lives={LIVES} />);
    fireEvent.click(boton());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'No, volver' }));
    fireEvent.click(boton());
    await confirmar();
    expect(screen.getByRole('alert').textContent).toBe('Escribí el motivo antes de seguir.');
    expect(mocks.ejecutar).not.toHaveBeenCalled();
    escribir();
    await confirmar();
    expect(mocks.ejecutar).toHaveBeenCalledWith({ tipo: 'tag', id: 'l1', clave: 'iphon' }, 'Engaña');
    expect(mocks.refrescar).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Quitamos el tag “iPhone”.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Tags de lives' })));
  });

  it('muestra el error y deja el diálogo para reintentar', async () => {
    mocks.ejecutar.mockResolvedValue({ ok: false, error: 'No podés hacer esto.' });
    render(<TagsLives lives={LIVES} />);
    fireEvent.click(boton());
    escribir();
    await confirmar();
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('No podés hacer esto.');
  });

  it('avisa cuando no hay tags o no se pudieron cargar', () => {
    const { rerender } = render(<TagsLives lives={[]} />);
    expect(screen.getByText('No hay lives al aire con tags.')).toBeTruthy();
    rerender(<TagsLives lives={null} />);
    expect(screen.getByRole('alert').textContent).toBe('No pudimos cargar los tags.');
  });
});
