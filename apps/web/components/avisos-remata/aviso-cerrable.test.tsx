import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AvisoCerrable } from './aviso-cerrable';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const montar = (id: string) => render(<AvisoCerrable id={id}>Tu cuenta está habilitada otra vez.</AvisoCerrable>);

it('se cierra y no vuelve para el mismo aviso, pero sí para otro', () => {
  montar('a');
  fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
  expect(screen.queryByRole('status')).toBeNull();
  cleanup();
  montar('a');
  expect(screen.queryByRole('status')).toBeNull();
  cleanup();
  montar('b');
  expect(screen.getByRole('status')).toBeTruthy();
});

it('se puede cerrar aunque el navegador no guarde', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('lleno'); });
  montar('a');
  fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
  expect(screen.queryByRole('status')).toBeNull();
});
