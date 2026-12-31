import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIMITE_VERIFICADAS_MS, leerVerificadas } from './verificadas';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `u${i}`);

describe('leerVerificadas', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pregunta en lotes de hasta 100 ids distintos', async () => {
    const rpc = vi.fn(async (_f: string, { p_ids }: { p_ids: string[] }) => ({ data: [p_ids[0]], error: null }));
    const verificadas = await leerVerificadas({ rpc }, [...ids(150), 'u0', 'u1']);
    expect(rpc.mock.calls.map(([f, a]) => [f, a.p_ids.length])).toEqual([['cuentas_verificadas', 100], ['cuentas_verificadas', 50]]);
    expect([...verificadas]).toEqual(['u0', 'u100']);
  });

  it('sin ids no consulta', async () => {
    const rpc = vi.fn();
    expect((await leerVerificadas({ rpc }, [])).size).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['responde con error', async () => ({ data: ['u0'], error: { message: 'x' } })],
    ['se cae', async () => { throw new Error('sin red'); }],
    ['devuelve otra cosa', async () => ({ data: { ok: true }, error: null })],
  ])('si la base %s, no marca a nadie', async (_caso, rpc) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await leerVerificadas({ rpc }, ['u0'])).size).toBe(0);
  });

  it('si tarda demasiado, deja de esperar y no marca a nadie', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const lectura = leerVerificadas({ rpc: () => new Promise(() => {}) }, ['u0']);
    await vi.advanceTimersByTimeAsync(LIMITE_VERIFICADAS_MS);
    expect((await lectura).size).toBe(0);
  });
});
