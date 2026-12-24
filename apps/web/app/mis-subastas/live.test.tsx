import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MOCK_SUBASTAS } from '@/lib/mocks/data';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(url); }, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => null }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => null }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'vend-1' } }) }));
vi.mock('@/lib/subastas/queries', () => ({
  getSubastasPorVendedor: async () => [{ ...MOCK_SUBASTAS[0], estado: 'pausada' }, { ...MOCK_SUBASTAS[1], estado: 'cancelada' }],
}));
vi.mock('@/lib/subastas/queries-ordenes-live', () => ({
  getOrdenesLive: async () => [{
    id: 'ord-live', monto: 650, producto: { titulo: 'Sillón azul', foto: null }, comprador: { nombreCompleto: 'María López' },
  }],
}));

import MisSubastasPage from './page';

afterEach(cleanup);

it('la pausada sigue en Activas y las ventas en lives se abren por id de orden', async () => {
  render(await MisSubastasPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText('En pausa')).toBeTruthy();
  expect(screen.getByRole('link', { name: /Activas/ }).textContent).toContain('1');
  expect(screen.getByRole('link', { name: 'Sillón azul' }).getAttribute('href')).toBe('/ordenes/live/ord-live');
  expect(screen.getByText('Pagada en un live')).toBeTruthy();
});

it('los productos sin subasta aparecen con el botón para subastarlos', async () => {
  render(await MisSubastasPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('heading', { name: 'Sin publicar' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Subastar Licuadora de vaso de vidrio' }).getAttribute('href')).toMatch(/^\/publicar\?producto=/);
});

it('cualquier vendedor puede ir al estudio desde acá', async () => {
  render(await MisSubastasPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('link', { name: 'Transmitir en vivo' }).getAttribute('href')).toBe('/lives/estudio');
});

it('la cancelada por una venta en vivo está en Finalizadas', async () => {
  render(await MisSubastasPage({ searchParams: Promise.resolve({ tab: 'finalizadas' }) }));
  expect(screen.getByText('Cancelada')).toBeTruthy();
  expect(screen.getByRole('link', { name: /Finalizadas/ }).textContent).toContain('1');
});
