import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HomePage from './page';

const consultas = vi.hoisted(() => ({ calientes: [] as unknown[], cerrando: [] as unknown[] }));
vi.mock('@/lib/subastas/queries', () => ({
  getSubastasCalientes: async () => consultas.calientes,
  getSubastasCerrandoPronto: async () => consultas.cerrando,
}));
vi.mock('@/components/subastas/subasta-card', () => ({
  SubastaCard: ({ subasta }: { subasta: { id: string } }) => <div data-testid="card">{subasta.id}</div>,
}));
vi.mock('@/components/landing/hero', () => ({ Hero: () => null }));

const s = (id: string, estado = 'activa') => ({ id, estado });

async function montar(calientes: unknown[], cerrando: unknown[]) {
  consultas.calientes = calientes;
  consultas.cerrando = cerrando;
  render(await HomePage());
}
const tarjetas = () => screen.queryAllByTestId('card').map((c) => c.textContent);

afterEach(cleanup);

describe('portada', () => {
  it('no repite entre secciones', async () => {
    await montar([s('a'), s('b')], [s('a'), s('c'), s('d')]);
    expect(tarjetas()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('si las calientes están todas en pausa, encabeza una activa', async () => {
    await montar([s('p1', 'pausada'), s('p2', 'pausada')], [s('a'), s('b'), s('p1', 'pausada')]);
    expect(tarjetas()).toEqual(['a', 'b', 'p1', 'p2']);
    const primera = screen.getAllByRole('heading', { level: 2 })[0];
    expect(within(primera).getByText('Cerrando pronto')).toBeInTheDocument();
  });

  it('una sección oculta por tener una sola no se lleva la subasta en pausa', async () => {
    await montar([s('p', 'pausada')], [s('a'), s('p', 'pausada')]);
    expect(tarjetas()).toEqual(['a', 'p']);
  });
});
