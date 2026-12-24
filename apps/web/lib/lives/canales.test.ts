// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { limpiarCanalesFinalizados } from './canales';
import { crearFakeDb, type FilaCanal, type FilaLive } from './fake-db';
import { MockLiveVideoProvider } from './video/mock-provider';
import { LiveVideoError } from './video/types';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ admin: vi.fn(), provider: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: mocks.admin }));
vi.mock('./video', () => ({ getLiveVideoProvider: mocks.provider }));

const live = (id: string, estado: string): FilaLive => ({ id, vendedor_id: 'v1', estado, playback_url: null });
const canal = (liveId: string): FilaCanal => ({
  live_id: liveId,
  channel_arn: `mock-canal-${liveId}`,
  stream_key: 'sk',
  ingest_endpoint: 'ingest',
});

let db: ReturnType<typeof crearFakeDb>;
let provider: MockLiveVideoProvider;

beforeEach(() => {
  db = crearFakeDb({
    lives: [live('l1', 'finalizado'), live('l2', 'en_vivo'), live('l3', 'finalizado')],
    canales: [canal('l1'), canal('l2'), canal('l3')],
  });
  provider = new MockLiveVideoProvider();
  mocks.admin.mockReturnValue(db);
  mocks.provider.mockReturnValue(provider);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const restantes = () => db.tablas.live_canales?.map((c) => c.live_id);

describe('limpiarCanalesFinalizados', () => {
  it('detiene y elimina solo los canales de lives finalizados', async () => {
    const detener = vi.spyOn(provider, 'detenerStream');
    const eliminar = vi.spyOn(provider, 'eliminarCanal');
    expect(await limpiarCanalesFinalizados()).toEqual({ ok: true, limpiados: 2, pendientes: 0 });
    expect(detener.mock.calls).toEqual([['mock-canal-l1'], ['mock-canal-l3']]);
    expect(eliminar.mock.calls).toEqual([['mock-canal-l1'], ['mock-canal-l3']]);
    expect(restantes()).toEqual(['l2']);
  });

  it('con liveId limpia solo ese, y nunca uno sin finalizar', async () => {
    expect(await limpiarCanalesFinalizados({ liveId: 'l3' })).toEqual({ ok: true, limpiados: 1, pendientes: 0 });
    expect(await limpiarCanalesFinalizados({ liveId: 'l2' })).toEqual({ ok: true, limpiados: 0, pendientes: 0 });
    expect(restantes()).toEqual(['l1', 'l2']);
  });

  it('un fallo del proveedor deja el canal para reintentar y sigue con los demás', async () => {
    vi.spyOn(provider, 'eliminarCanal').mockRejectedValueOnce(new LiveVideoError('IVS: DeleteChannel falló (X).'));
    expect(await limpiarCanalesFinalizados()).toEqual({ ok: true, limpiados: 1, pendientes: 1 });
    expect(restantes()).toEqual(['l1', 'l2']);
    expect(await limpiarCanalesFinalizados()).toEqual({ ok: true, limpiados: 1, pendientes: 0 });
    expect(restantes()).toEqual(['l2']);
  });

  it('los que fallan no bloquean a los demás aunque llenen el lote', async () => {
    const eliminar = provider.eliminarCanal;
    vi.spyOn(provider, 'eliminarCanal').mockImplementation(async (arn) => {
      if (arn === 'mock-canal-l1') throw new LiveVideoError('IVS: DeleteChannel falló (X).');
      await eliminar(arn);
    });
    expect(await limpiarCanalesFinalizados({ limite: 1 })).toEqual({ ok: true, limpiados: 0, pendientes: 1 });
    expect(await limpiarCanalesFinalizados({ limite: 1 })).toEqual({ ok: true, limpiados: 1, pendientes: 0 });
    expect(restantes()).toEqual(['l1', 'l2']);
  });

  it('el proveedor simulado no da por borrado un canal real', async () => {
    db.tablas.live_canales = [{ ...canal('l1'), channel_arn: 'arn:aws:ivs:us-east-1:1:channel/x' }];
    expect(await limpiarCanalesFinalizados()).toEqual({ ok: true, limpiados: 0, pendientes: 1 });
    expect(restantes()).toEqual(['l1']);
  });

  it('si falla detener, igual intenta eliminar', async () => {
    vi.spyOn(provider, 'detenerStream').mockRejectedValue(new LiveVideoError('IVS: StopStream falló (X).'));
    expect(await limpiarCanalesFinalizados()).toEqual({ ok: true, limpiados: 2, pendientes: 0 });
  });

  it('nunca lanza: sin admin, sin configuración o con la base caída', async () => {
    const fallido = { ok: false, limpiados: 0, pendientes: 0 };
    mocks.admin.mockReturnValueOnce(null);
    expect(await limpiarCanalesFinalizados()).toEqual(fallido);
    mocks.provider.mockImplementationOnce(() => { throw new LiveVideoError('Configuración de IVS incompleta.'); });
    expect(await limpiarCanalesFinalizados()).toEqual(fallido);
    db.fallos.add('live_canales.select');
    expect(await limpiarCanalesFinalizados()).toEqual(fallido);
    expect(restantes()).toEqual(['l1', 'l2', 'l3']);
  });

  it('no registra valores de AWS de errores ajenos', async () => {
    vi.spyOn(provider, 'eliminarCanal').mockRejectedValue(new Error('arn:aws:ivs:secreto'));
    await limpiarCanalesFinalizados();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('secreto');
  });
});

describe('presupuesto de tiempo de la limpieza', () => {
  const colgado = () => new Promise<void>(() => {});
  const IDS = Array.from({ length: 20 }, (_, i) => `c${String(i).padStart(2, '0')}`);

  beforeEach(() => {
    vi.useFakeTimers();
    db = crearFakeDb({ lives: IDS.map((id) => live(id, 'finalizado')), canales: IDS.map(canal) });
    mocks.admin.mockReturnValue(db);
  });

  const marcados = () => db.tablas.live_canales?.filter((c) => c.limpieza_fallida_en).map((c) => c.live_id);

  async function correr(ms: number, opciones?: { liveId: string }) {
    const fin = vi.fn();
    void limpiarCanalesFinalizados(opciones).then(fin);
    await vi.advanceTimersByTimeAsync(ms);
    expect(fin).toHaveBeenCalled();
    return fin.mock.calls[0]?.[0];
  }

  it('el lote responde en 40 s, marca lo que falló y la siguiente corrida sigue con otros', async () => {
    const detener = vi.spyOn(provider, 'detenerStream').mockImplementation(colgado);
    vi.spyOn(provider, 'eliminarCanal').mockImplementation(colgado);
    const primero = await correr(40_000);
    const iniciados = detener.mock.calls.map(([arn]) => arn);
    expect(primero).toEqual({ ok: true, limpiados: 0, pendientes: iniciados.length });
    expect(iniciados.length).toBeLessThan(IDS.length);
    expect(marcados()).toHaveLength(iniciados.length);
    // Lo abandonado no puede seguir abriendo canales.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(detener).toHaveBeenCalledTimes(iniciados.length);

    detener.mockClear();
    await correr(40_000);
    expect(iniciados).not.toContain(detener.mock.calls[0]?.[0]);
  });

  it('con liveId responde en 10 s', async () => {
    vi.spyOn(provider, 'detenerStream').mockImplementation(colgado);
    expect(await correr(10_000, { liveId: 'c00' })).toEqual({ ok: true, limpiados: 0, pendientes: 1 });
  });

  it('con la base colgada también responde a tiempo', async () => {
    mocks.admin.mockReturnValue({ from: () => {
      const consulta: Record<string, unknown> = { then: () => {} };
      for (const paso of ['select', 'eq', 'order', 'limit']) consulta[paso] = () => consulta;
      return consulta;
    } });
    expect(await correr(40_000)).toEqual({ ok: false, limpiados: 0, pendientes: 0 });
  });
});
