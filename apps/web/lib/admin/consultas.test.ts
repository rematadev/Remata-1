import { beforeEach, expect, it, vi } from 'vitest';
import { consultasAdmin } from './consultas';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), niveles: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('./niveles', () => ({ leerNiveles: mocks.niveles }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => ({ rpc: mocks.rpc }) }));
beforeEach(() => { mocks.rpc.mockReset(); mocks.niveles.mockReset(); });

it('denies ordinary accounts without reading private records', async () => {
  mocks.niveles.mockResolvedValue([]);
  expect(await consultasAdmin()).toBeNull();
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it('does not grant access when the permission check fails', async () => {
  mocks.niveles.mockRejectedValue(new Error('No pudimos comprobar el permiso de administración.'));
  await expect(consultasAdmin()).rejects.toThrow('No pudimos comprobar el permiso de administración.');
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it('each query asks only for its own data', async () => {
  mocks.niveles.mockResolvedValue(['moderador']);
  mocks.rpc.mockResolvedValue({ data: [], error: null });
  const admin = await consultasAdmin();
  await admin?.cuentas('prueba');
  await admin?.historial();
  expect(mocks.rpc.mock.calls).toEqual([['buscar_cuentas_admin', { p_busqueda: 'prueba' }], ['historial_admin', {}]]);
});
