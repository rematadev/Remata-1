import { beforeEach, expect, it, vi } from 'vitest';
import { consultasAdmin } from './consultas';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => ({ rpc }) }));
beforeEach(() => { rpc.mockReset(); });

it('denies ordinary accounts without reading private records', async () => {
  rpc.mockResolvedValue({ data: false, error: null });
  expect(await consultasAdmin()).toBeNull();
  expect(rpc.mock.calls).toEqual([['es_admin_remata']]);
});

it('does not grant access when the permission check fails', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'offline' } });
  await expect(consultasAdmin()).rejects.toThrow('No pudimos comprobar el permiso de administración.');
  expect(rpc.mock.calls).toEqual([['es_admin_remata']]);
});

it('queries accounts and history only after verifying the caller', async () => {
  rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValue({ data: [], error: null });
  const admin = await consultasAdmin();
  await admin?.cuentas('prueba');
  await admin?.historial();
  expect(rpc.mock.calls).toEqual([['es_admin_remata'], ['buscar_cuentas_admin', { p_busqueda: 'prueba' }], ['historial_admin']]);
});
