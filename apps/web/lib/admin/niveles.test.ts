import { beforeEach, expect, it, vi } from 'vitest';
import { leerNiveles } from './niveles';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), cliente: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: mocks.cliente }));

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.cliente.mockResolvedValue({ rpc: mocks.rpc });
});

it('devuelve los niveles de quien llama', async () => {
  mocks.rpc.mockResolvedValue({ data: ['moderador', 'pagos'], error: null });
  expect(await leerNiveles()).toEqual(['moderador', 'pagos']);
  expect(mocks.rpc.mock.calls).toEqual([['mis_niveles_remata']]);
});

it('en modo de muestra no hay niveles', async () => {
  mocks.cliente.mockResolvedValue(null);
  expect(await leerNiveles()).toEqual([]);
});

it.each([
  ['la base falla', { data: null, error: { message: 'x' } }],
  ['la respuesta no es una lista', { data: { ok: true }, error: null }],
])('no confunde una falla con no tener permiso: %s', async (_nombre, respuesta) => {
  mocks.rpc.mockResolvedValue(respuesta);
  await expect(leerNiveles()).rejects.toThrow('No pudimos comprobar el permiso de administración.');
});
