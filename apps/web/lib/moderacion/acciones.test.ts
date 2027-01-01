import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ejecutar } from './acciones';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({ rpc }) }));
beforeEach(() => vi.clearAllMocks());

describe('acciones de moderación', () => {
  it('manda los argumentos de cada función', async () => {
    rpc.mockResolvedValue({ data: { ok: true }, error: null });
    await ejecutar({ tipo: 'ocultar', id: 's1' }, 'm');
    await ejecutar({ tipo: 'sacar', id: 'p1' }, 'm');
    await ejecutar({ tipo: 'banear', id: 'u1' }, 'm');
    expect(rpc.mock.calls[0]).toEqual(['ocultar_subasta', { p_subasta_id: 's1', p_motivo: 'm' }]);
    expect(rpc.mock.calls[1]).toEqual(['sacar_producto_live_admin', { p_live_producto_id: 'p1', p_motivo: 'm' }]);
    expect(rpc.mock.calls[2]).toEqual(['moderar_cuenta', { p_usuario: 'u1', p_accion: 'baneada', p_motivo: 'm' }]);
  });

  it.each(['NO_AUTORIZADO', 'MOTIVO_INVALIDO', 'NO_ENCONTRADA', 'CON_VENTA', 'ESTADO_INVALIDO', 'ES_PROPIA', 'ES_DEL_EQUIPO'])(
    'traduce %s', async (codigo) => {
      rpc.mockResolvedValue({ data: { ok: false, codigo }, error: null });
      const r = await ejecutar({ tipo: 'cancelar', id: 's1' }, 'm');
      expect(r.ok).toBe(false);
      expect(!r.ok && r.error).toMatch(/[a-záéíóú] /);
      expect(!r.ok && r.error).not.toContain(codigo);
    });

  it('sin respuesta dice que no se sabe', async () => {
    rpc.mockRejectedValue(new Error('red'));
    const r = await ejecutar({ tipo: 'cortar', id: 'l1' }, 'm');
    expect(!r.ok && r.error).toContain('No sabemos si llegó');
  });

  it('moderar_cuenta en false no es un éxito', async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect((await ejecutar({ tipo: 'revisar', id: 'u1' }, 'm')).ok).toBe(false);
  });
});
