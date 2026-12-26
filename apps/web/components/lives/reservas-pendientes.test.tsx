import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ salida: {} as object, llamadas: [] as unknown[][], conQr: false }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => {
    const consulta: Record<string, unknown> = { then: (listo: (v: object) => void) => listo(db.salida) };
    for (const metodo of ['select', 'eq', 'gt']) {
      consulta[metodo] = (...args: unknown[]) => (db.llamadas.push([metodo, ...args]), consulta);
    }
    return { rpc: async () => ({ data: db.conQr, error: null }), from: (tabla: string) => (db.llamadas.push(['from', tabla]), consulta) };
  },
}));

import { ReservasPendientes } from './reservas-pendientes';

const mostrar = async (rol: 'comprador' | 'vendedor') => render(<>{await ReservasPendientes({ userId: 'u1', rol })}</>);

beforeEach(() => {
  db.llamadas = [];
  db.conQr = false;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('sin reservas abiertas no muestra nada', async () => {
  db.salida = { count: 0, error: null };
  expect((await mostrar('vendedor')).container.innerHTML).toBe('');
});

it('el vendedor vuelve al estudio y solo cuentan las suyas, abiertas y sin vencer', async () => {
  db.salida = { count: 2, error: null };
  await mostrar('vendedor');
  expect(screen.getByText('Tenés 2 reservas de lives por cobrar.')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Ir al estudio' }).getAttribute('href')).toBe('/lives/estudio');
  expect(db.llamadas).toEqual(expect.arrayContaining([
    ['from', 'live_reservas'], ['eq', 'vendedor_id', 'u1'], ['eq', 'estado', 'abierta'], ['gt', 'vence_en', expect.any(String)],
  ]));
});

it('con el cobro por QR no le pide al vendedor que confirme el pago', async () => {
  db.salida = { count: 1, error: null };
  await mostrar('vendedor');
  expect(screen.getByText(/Si no confirmás el pago/)).toBeTruthy();
  cleanup();
  db.conQr = true;
  await mostrar('vendedor');
  expect(screen.queryByText(/confirmás/)).toBeNull();
  expect(screen.getByText(/Se marcan vendidas solas cuando entra el pago/)).toBeTruthy();
});

it('el comprador vuelve a Lives', async () => {
  db.salida = { count: 1, error: null };
  await mostrar('comprador');
  expect(screen.getByText('Tenés 1 reserva de un live por pagar.')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Ver en Lives' }).getAttribute('href')).toBe('/lives');
  expect(db.llamadas).toContainEqual(['eq', 'comprador_id', 'u1']);
});

it('si no se pudo leer lo dice y deja el camino', async () => {
  db.salida = { count: null, error: { code: '500' } };
  await mostrar('vendedor');
  expect(screen.getByRole('alert').textContent).toContain('No pudimos revisar');
  expect(screen.getByRole('link', { name: 'Ir al estudio' })).toBeTruthy();
});
