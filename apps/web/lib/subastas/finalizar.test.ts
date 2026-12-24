import { afterEach, describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: createClientMock,
}));

import { finalizarSubastaSiVencio, vencerReservasLive } from './finalizar';

afterEach(() => {
  vi.restoreAllMocks();
  createClientMock.mockReset();
});

describe('finalizarSubastaSiVencio', () => {
  it('llama a finalizar_subastas_vencidas con el id de la subasta', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    createClientMock.mockResolvedValue({ rpc });

    await expect(finalizarSubastaSiVencio('sub-123')).resolves.toBeUndefined();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('finalizar_subastas_vencidas', { p_subasta_id: 'sub-123' });
  });

  it('conserva el this del cliente (rpc de supabase-js usa this.rest)', async () => {
    const llamadas: unknown[][] = [];
    class ClienteFalso {
      rest = {
        rpc: (...args: unknown[]) => {
          llamadas.push(args);
          return Promise.resolve({ data: 0, error: null });
        },
      };
      rpc(fn: string, args: object) {
        return this.rest.rpc(fn, args);
      }
    }
    createClientMock.mockResolvedValue(new ClienteFalso());
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await finalizarSubastaSiVencio('sub-9');

    expect(consoleError).not.toHaveBeenCalled();
    expect(llamadas).toEqual([['finalizar_subastas_vencidas', { p_subasta_id: 'sub-9' }]]);
  });

  it('no lanza y registra el error cuando la RPC falla', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'boom' } });
    createClientMock.mockResolvedValue({ rpc });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(finalizarSubastaSiVencio('sub-123')).resolves.toBeUndefined();

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0]?.[0])).toContain('finalizar_subastas_vencidas');
  });

  it('no lanza y registra el error cuando la RPC rechaza', async () => {
    const rpc = vi.fn().mockRejectedValue(new Error('network'));
    createClientMock.mockResolvedValue({ rpc });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(finalizarSubastaSiVencio('sub-123')).resolves.toBeUndefined();

    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it('en mock mode (sin cliente Supabase) no hace nada', async () => {
    createClientMock.mockResolvedValue(null);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(finalizarSubastaSiVencio('sub-123')).resolves.toBeUndefined();

    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('vencerReservasLive', () => {
  it('pide vencer las reservas y nunca lanza', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 0, error: null });
    createClientMock.mockResolvedValue({ rpc });
    await vencerReservasLive();
    expect(rpc).toHaveBeenCalledWith('vencer_reservas_live');

    vi.spyOn(console, 'error').mockImplementation(() => {});
    createClientMock.mockRejectedValue(new Error('sin red'));
    await expect(vencerReservasLive()).resolves.toBeUndefined();
  });
});
