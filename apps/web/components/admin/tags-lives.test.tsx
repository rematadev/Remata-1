import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TagsLives } from './tags-lives';

const mocks = vi.hoisted(() => ({ quitar: vi.fn() }));
vi.mock('@/lib/admin/tags', () => ({ quitarTagLive: mocks.quitar }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const LIVES = [{ live_id: 'l1', titulo: 'Ropa', vendedor: 'Ana', tags: [{ clave: 'iphon', tag: 'iPhone' }] }];
const boton = () => screen.getByRole('button', { name: 'Quitar el tag iPhone del live Ropa' });

describe('tags de lives en administración', () => {
  it('pide confirmación antes de quitar', async () => {
    mocks.quitar.mockResolvedValue({ ok: true });
    render(<TagsLives lives={LIVES} />);
    fireEvent.click(boton());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(mocks.quitar).not.toHaveBeenCalled();
    fireEvent.click(boton());
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Sí, quitar' })));
    expect(mocks.quitar).toHaveBeenCalledWith('l1', 'iphon');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Quitamos el tag “iPhone”.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Tags de lives' })));
  });

  it('muestra el error y deja el diálogo para reintentar', async () => {
    mocks.quitar.mockResolvedValue({ ok: false, error: 'No estás autorizado.' });
    render(<TagsLives lives={LIVES} />);
    fireEvent.click(boton());
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Sí, quitar' })));
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('No estás autorizado.');
  });

  it('avisa cuando no hay tags o no se pudieron cargar', () => {
    const { rerender } = render(<TagsLives lives={[]} />);
    expect(screen.getByText('No hay lives al aire con tags.')).toBeTruthy();
    rerender(<TagsLives lives={null} />);
    expect(screen.getByRole('alert').textContent).toBe('No pudimos cargar los tags.');
  });
});
