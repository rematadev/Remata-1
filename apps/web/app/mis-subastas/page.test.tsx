import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MOCK_SUBASTAS } from '@/lib/mocks/data';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(url); }, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => null }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => null }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'vend-1' } }) }));
const propias = vi.hoisted(() => ({ finalizada: false, dias: 0, republicadoId: null as string | null }));
vi.mock('@/lib/subastas/queries', () => ({
  getSubastasPorVendedor: async () => [propias.finalizada ? { ...MOCK_SUBASTAS[0], estado: 'finalizada' } : MOCK_SUBASTAS[0]],
}));
vi.mock('@/lib/subastas/queries-plazos', () => ({
  getOrdenesDeSubastas: async (ids: string[]) => new Map(ids.map((id) => [id, { id: 'o1', sinPago: true, canceladaEn: new Date(Date.now() - propias.dias * 86_400_000).toISOString(), republicadoId: propias.republicadoId }])),
}));
vi.mock('@/lib/subastas/queries-ordenes-live', () => ({ getOrdenesLive: async () => null }));

import MisSubastasPage from './page';

afterEach(cleanup);

it('si fallan las ventas en lives lo dice y las publicaciones siguen', async () => {
  render(await MisSubastasPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar tus ventas en lives');
  expect(screen.getByRole('link', { name: /Activas/ }).textContent).toContain('1');
});

it('una venta que no se pagó ofrece volver a publicar', async () => {
  propias.finalizada = true;
  render(await MisSubastasPage({ searchParams: Promise.resolve({ tab: 'finalizadas' }) }));
  expect(screen.getByText('No se pagó a tiempo')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Volver a publicar' })).toBeTruthy();
});

it('al entrar avisa de la venta caída, hasta republicarla o por una semana', async () => {
  propias.finalizada = true;
  const aviso = async () => {
    cleanup();
    render(await MisSubastasPage({ searchParams: Promise.resolve({}) }));
    return screen.queryByRole('link', { name: 'Ver y volver a publicar' });
  };
  expect((await aviso())?.getAttribute('href')).toBe(`/ordenes/${MOCK_SUBASTAS[0].id}`);
  propias.dias = 8;
  expect(await aviso()).toBeNull();
  propias.dias = 0;
  propias.republicadoId = 'p2';
  expect(await aviso()).toBeNull();
});
