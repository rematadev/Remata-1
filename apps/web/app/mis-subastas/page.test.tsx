import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MOCK_SUBASTAS } from '@/lib/mocks/data';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(url); }, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => null }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => null }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'vend-1' } }) }));
vi.mock('@/lib/subastas/queries', () => ({ getSubastasPorVendedor: async () => [MOCK_SUBASTAS[0]] }));
vi.mock('@/lib/subastas/queries-ordenes-live', () => ({ getOrdenesLive: async () => null }));

import MisSubastasPage from './page';

afterEach(cleanup);

it('si fallan las ventas en lives lo dice y las publicaciones siguen', async () => {
  render(await MisSubastasPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar tus ventas en lives');
  expect(screen.getByRole('link', { name: /Activas/ }).textContent).toContain('1');
});
