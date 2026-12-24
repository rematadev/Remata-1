import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { recordarNombres, sinQuitar } from './avisos-vencidas';
import type { ReservaVencida, ReservaVendedor } from './types';

const abierta = (id: string, compradorNombre: string) => ({ id, compradorNombre }) as ReservaVendedor;
const vencida = (id: string) => ({ id, compradorNombre: null }) as ReservaVencida;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it('recuerda el nombre mientras el aviso puede mostrarse y después lo borra del dispositivo', () => {
  recordarNombres([abierta('r1', 'Rodrigo G.')]);
  vi.advanceTimersByTime(24 * 3_600_000);
  expect(sinQuitar([vencida('r1')])[0].compradorNombre).toBe('Rodrigo G.');
  vi.advanceTimersByTime(2 * 3_600_000);
  expect(sinQuitar([vencida('r1')])[0].compradorNombre).toBeNull();
  expect(JSON.stringify({ ...localStorage })).not.toContain('Rodrigo');
});
