import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { SubastaRetirada } from '@/components/moderacion/subasta-retirada';
import { leerRetirada } from './retirada';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('@/components/moderacion/moderar-subasta', () => ({ ModerarSubasta: () => null }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => ({
    rpc,
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }),
  }),
}));

const id = '00000000-0000-4000-8000-000000000001';
const aviso = {
  id: 1, accion: 'subasta_ocultada', objetivo_tipo: 'subasta', objetivo_id: id, titulo: 'Mesa ratona', detalle: null,
  live_id: null, motivo: 'Foto ajena', creado_en: '2026-12-31T00:00:00Z', vigente: true,
};

beforeEach(() => rpc.mockReset());

it('tells the seller why their hidden auction cannot be seen', async () => {
  rpc.mockResolvedValue({ data: { ok: true, avisos: [aviso] }, error: null });
  const retirada = await leerRetirada(id, 'vendedor');
  const html = renderToStaticMarkup(<SubastaRetirada subastaId={id} retirada={retirada!} />);
  for (const texto of ['Mesa ratona', 'Remata ocultó tu subasta', 'Foto ajena', 'href="/mis-subastas"']) expect(html).toContain(texto);
});

it('stays not found for someone without a notice, a bid or a role', async () => {
  rpc.mockImplementation(async (nombre: string) => ({ data: nombre === 'mis_avisos_remata' ? { ok: true, avisos: [] } : { ok: false }, error: null }));
  expect(await leerRetirada(id, 'otro')).toBeNull();
});
