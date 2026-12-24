import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const subasta = vi.hoisted(() => ({ estado: 'pausada' }));
vi.mock('next/navigation', () => ({ notFound: () => { throw Error('404'); }, redirect: () => { throw Error('302'); } }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'vend-1' } }) }));
vi.mock('@/lib/subastas/finalizar', () => ({ finalizarSubastaSiVencio: async () => {} }));
vi.mock('@/lib/subastas/queries', () => ({
  getSubastaById: async () => ({ estado: subasta.estado, ganadorId: null, vendedor: { id: 'vend-1' } }),
}));
vi.mock('@/lib/entrega/actions', () => ({ proponerEntrega: vi.fn(), confirmarEntrega: vi.fn() }));
vi.mock('@/lib/subastas/actions-calificar', () => ({ calificarVendedor: vi.fn() }));

import OrdenPage from './page';

afterEach(cleanup);

describe('/ordenes/[id] sin orden de subasta', () => {
  it.each([['pausada', 'Subasta en pausa'], ['cancelada', 'Subasta cancelada']])('%s no se presenta como activa', async (valor, titulo) => {
    subasta.estado = valor;
    render(await OrdenPage({ params: Promise.resolve({ id: 'sub-1' }) }));
    expect(screen.getByRole('heading', { name: titulo })).toBeTruthy();
    expect(screen.queryByText('Subasta todavía activa')).toBeNull();
  });
});
