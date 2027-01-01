import { beforeEach, expect, it, vi } from 'vitest';
import { leerRetirada } from './retirada';

const mocks = vi.hoisted(() => ({ aviso: vi.fn(), rpc: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => {
    const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: mocks.aviso };
    return { from: () => consulta, rpc: mocks.rpc };
  },
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: { ok: false, codigo: 'NO_AUTORIZADO' }, error: null });
});

it.each([
  ['Remata canceló la subasta de "Consola".', 'Remata canceló esta subasta'],
  ['Remata ocultó la subasta de "Consola". Tu puja ya no cuenta.', 'Remata ocultó esta subasta. Tu puja ya no cuenta.'],
])('quien pujó se entera: %s', async (mensaje, postor) => {
  mocks.aviso.mockResolvedValue({ data: { mensaje }, error: null });
  expect(await leerRetirada('s1', 'u1')).toEqual({ titulo: 'Consola', estado: null, postor });
});

it('otro aviso o ninguno: no hay nada que mostrar', async () => {
  mocks.aviso.mockResolvedValue({ data: { mensaje: 'Se vendió en un live.' }, error: null });
  expect(await leerRetirada('s1', 'u1')).toBeNull();
});

it('el equipo ve lo retirado', async () => {
  mocks.aviso.mockResolvedValue({ data: null, error: null });
  mocks.rpc.mockResolvedValue({ data: { ok: true, publicaciones: [{ subasta_id: 's1', titulo: 'Consola', estado: 'oculta' }] }, error: null });
  expect(await leerRetirada('s1', 'u1')).toEqual({ titulo: 'Consola', estado: 'oculta' });
});
