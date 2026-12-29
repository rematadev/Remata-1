import { it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import MisSubastasPage from './page';
vi.mock('@/lib/publicar/archivados', () => ({ getArchivados: async () => [] }));
vi.mock('@/lib/publicar/borradores', () => ({ getBorradores: async () => ({ tipo: 'ok', borradores: [] }) }));
vi.mock('@/components/lives/reservas-pendientes', () => ({ ReservasPendientes: async () => null }));
vi.mock('@/lib/subastas/queries-ordenes-live', () => ({ getOrdenesLive: async () => [] }));
vi.mock('@/components/subastas/feed-realtime-refresher', () => ({ FeedRealtimeRefresher: () => null }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'seller' } }) }));
vi.mock('@/lib/subastas/queries', () => ({ getSubastasPorVendedor: async () => [] }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => ({ rpc: async (name: string) => ({ data: name === 'mis_resultados_retenidos' ? [{ id: '1', titulo: 'Bicicleta' }] : [] }) }) }));
it('informa al vendedor sin pedir pago ni entrega', async () => {
  vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');
  const html = renderToStaticMarkup(await MisSubastasPage({ searchParams: Promise.resolve({}) }));
  expect(html).toContain('Bicicleta');
  expect(html).toContain('Adjudicación en revisión. No pidas el pago ni prepares la entrega.');
});
