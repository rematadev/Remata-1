import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VenderPage from './page';

const subasta = (id: string, estado: string) => ({
  id, estado, totalPujas: 2, precioActual: 100, producto: { titulo: `Producto ${id}`, fotos: [] },
});
const consultas = vi.hoisted(() => ({ subastas: [] as unknown[] }));

vi.mock('@/lib/auth/queries/get-current-user', () => ({
  getCurrentUser: async () => ({
    status: 'authenticated',
    user: { id: 'u1', profile: { fullName: 'Ana Roca', storeSlug: null } },
  }),
}));
vi.mock('@/lib/subastas/queries', () => ({
  getVendedorStats: async () => ({ subastasActivas: 0, subastasFinalizadas: 0, totalPujas: 0, ingresosTotales: 0, subastasCanceladas: 0 }),
  getSubastasPorVendedor: async () => consultas.subastas,
}));
vi.mock('@/components/subastas/subasta-card', () => ({
  SubastaCard: ({ subasta: s }: { subasta: { id: string } }) => <div data-testid="card">{s.id}</div>,
}));

afterEach(cleanup);
const montar = async () => render(await VenderPage());

describe('/vender', () => {
  it('muestra una subasta pausada como "En pausa" y la deja entre las activas', async () => {
    consultas.subastas = [subasta('p', 'pausada'), subasta('a', 'activa'), subasta('f', 'finalizada')];
    await montar();
    expect(screen.getAllByTestId('card').map((c) => c.textContent)).toEqual(['a', 'p']);
    const fila = screen.getByRole('link', { name: /Producto p/ });
    expect(within(fila).getByText('En pausa')).toBeInTheDocument();
    expect(within(fila).queryByText('Programada')).toBeNull();
    expect(screen.getByRole('heading', { name: /Subastas en vivo/ })).toHaveTextContent('2');
  });

  it('conserva las insignias anteriores', async () => {
    consultas.subastas = [subasta('a', 'activa'), subasta('g', 'programada'), subasta('c', 'cancelada')];
    await montar();
    for (const [id, texto] of [['a', 'En vivo'], ['g', 'Programada'], ['c', 'Cancelada']]) {
      expect(within(screen.getByRole('link', { name: new RegExp(`Producto ${id}`) })).getByText(texto)).toBeInTheDocument();
    }
  });

  it('ofrece transmitir en vivo', async () => {
    consultas.subastas = [];
    await montar();
    expect(screen.getByRole('link', { name: /Transmitir en vivo/ })).toHaveAttribute('href', '/lives/estudio');
  });
});
