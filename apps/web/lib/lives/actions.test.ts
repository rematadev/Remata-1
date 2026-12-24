// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizarLive, prepararCanalLive } from './actions';
import { crearFakeDb, type FilaCanal } from './fake-db';
import { MockLiveVideoProvider } from './video/mock-provider';
import { LiveVideoError } from './video/types';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ admin: vi.fn(), provider: vi.fn(), server: vi.fn(), getUser: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: mocks.admin }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: mocks.server }));
vi.mock('./video', () => ({ getLiveVideoProvider: mocks.provider }));

const ID = '11111111-1111-4111-8111-111111111111';
const CANAL: FilaCanal = { live_id: ID, channel_arn: 'arn-1', stream_key: 'sk-1', ingest_endpoint: 'ingest-1' };

let db: ReturnType<typeof crearFakeDb>;
let provider: MockLiveVideoProvider;

function montar(opciones: { estado?: string; canales?: FilaCanal[]; playback?: string | null } = {}) {
  db = crearFakeDb({
    lives: [{ id: ID, vendedor_id: 'v1', estado: opciones.estado ?? 'preparando', playback_url: opciones.playback ?? null }],
    canales: opciones.canales,
  });
  mocks.admin.mockReturnValue(db);
  mocks.server.mockResolvedValue({ auth: { getUser: mocks.getUser }, from: db.from, rpc: mocks.rpc });
}

const live = () => db.tablas.lives?.[0];
const canales = () => db.tablas.live_canales;

beforeEach(() => {
  provider = new MockLiveVideoProvider();
  mocks.provider.mockReturnValue(provider);
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'v1' } }, error: null });
  mocks.rpc.mockReset().mockImplementation(async () => {
    Object.assign(live() ?? {}, { estado: 'finalizado' });
    return { data: { ok: true }, error: null };
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  montar();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('prepararCanalLive', () => {
  const CREDENCIALES = { ok: true, ingestEndpoint: 'mock.ingest.invalid', streamKey: `mock-stream-key-${ID}-1` };

  it('crea el canal, guarda secretos y playback, y devuelve solo la ingesta', async () => {
    expect(await prepararCanalLive(ID)).toEqual(CREDENCIALES);
    expect(canales()).toEqual([{
      live_id: ID,
      channel_arn: `mock-canal-${ID}-1`,
      stream_key: `mock-stream-key-${ID}-1`,
      ingest_endpoint: 'mock.ingest.invalid',
    }]);
    expect(live()?.playback_url).toBe(`https://mock.playback.invalid/mock-canal-${ID}-1.m3u8`);
  });

  it('si no se puede borrar el duplicado, igual devuelve el canal guardado y lo registra', async () => {
    vi.spyOn(provider, 'eliminarCanal').mockRejectedValue(new LiveVideoError('IVS: DeleteChannel falló (X).'));
    const [a, b] = await Promise.all([prepararCanalLive(ID), prepararCanalLive(ID)]);
    expect(a).toEqual(CREDENCIALES);
    expect(b).toEqual(CREDENCIALES);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain(`remata-live-${ID}`);
  });

  it('si finalizarLive corre mientras se crea el canal, no queda canal', async () => {
    const crear = provider.crearCanal.bind(provider);
    vi.spyOn(provider, 'crearCanal').mockImplementation(async (id) => {
      const canal = await crear(id);
      await finalizarLive(ID);
      return canal;
    });
    expect(await prepararCanalLive(ID)).toEqual({ ok: false, error: 'Este live ya finalizó.' });
    expect(canales()).toEqual([]);
  });

  it('una segunda llamada devuelve el mismo canal sin crear otro', async () => {
    const crear = vi.spyOn(provider, 'crearCanal');
    await prepararCanalLive(ID);
    expect(await prepararCanalLive(ID)).toEqual(CREDENCIALES);
    expect(crear).toHaveBeenCalledTimes(1);
  });

  it('dos llamadas simultáneas terminan con un solo canal y eliminan el sobrante', async () => {
    const eliminar = vi.spyOn(provider, 'eliminarCanal');
    const [a, b] = await Promise.all([prepararCanalLive(ID), prepararCanalLive(ID)]);
    expect(a).toEqual(CREDENCIALES);
    expect(b).toEqual(CREDENCIALES);
    expect(canales()).toHaveLength(1);
    expect(eliminar.mock.calls).toEqual([[`mock-canal-${ID}-2`]]);
    expect(live()?.playback_url).toBe(`https://mock.playback.invalid/mock-canal-${ID}-1.m3u8`);
  });

  it('completa un playback que quedó sin guardar', async () => {
    montar({ canales: [CANAL] });
    expect(await prepararCanalLive(ID)).toEqual({ ok: true, ingestEndpoint: 'ingest-1', streamKey: 'sk-1' });
    expect(live()?.playback_url).toBe('https://mock.playback.invalid/arn-1.m3u8');
  });

  it.each([
    ['sin sesión', () => mocks.getUser.mockResolvedValue({ data: { user: null }, error: null }), 'Necesitás iniciar sesión.'],
    ['otro vendedor', () => mocks.getUser.mockResolvedValue({ data: { user: { id: 'v2' } }, error: null }), 'Live no encontrado.'],
    ['live finalizado', () => montar({ estado: 'finalizado', canales: [CANAL] }), 'Este live ya finalizó.'],
  ])('%s: no crea ni revela nada', async (_nombre, preparar, error) => {
    preparar();
    const crear = vi.spyOn(provider, 'crearCanal');
    expect(await prepararCanalLive(ID)).toEqual({ ok: false, error });
    expect(crear).not.toHaveBeenCalled();
  });

  it('rechaza un id inválido', async () => {
    expect(await prepararCanalLive('x')).toEqual({ ok: false, error: 'Live no encontrado.' });
  });

  it('si el live finaliza mientras se crea, elimina el canal y no entrega la clave', async () => {
    const crear = provider.crearCanal.bind(provider);
    vi.spyOn(provider, 'crearCanal').mockImplementation(async (id) => {
      const canal = await crear(id);
      Object.assign(live() ?? {}, { estado: 'finalizado' });
      return canal;
    });
    expect(await prepararCanalLive(ID)).toEqual({ ok: false, error: 'Este live ya finalizó.' });
    expect(canales()).toEqual([]);
  });

  it('si la base rechaza el insert, elimina el canal creado', async () => {
    db.rechazos.add('live_canales.insert');
    const eliminar = vi.spyOn(provider, 'eliminarCanal');
    expect(await prepararCanalLive(ID)).toEqual({ ok: false, error: 'No pudimos preparar la transmisión. Intentá de nuevo.' });
    expect(eliminar).toHaveBeenCalledWith(`mock-canal-${ID}-1`);
  });

  it('si el insert se guardó pero la respuesta se perdió, usa ese canal y no lo elimina', async () => {
    db.respuestasPerdidas.add('live_canales.insert');
    const eliminar = vi.spyOn(provider, 'eliminarCanal');
    expect(await prepararCanalLive(ID)).toEqual(CREDENCIALES);
    expect(eliminar).not.toHaveBeenCalled();
    expect(canales()).toHaveLength(1);
    expect(live()?.playback_url).toBe(`https://mock.playback.invalid/mock-canal-${ID}-1.m3u8`);
  });

  it('si tampoco puede releer la fila, no elimina el canal y avisa cuál revisar', async () => {
    const crear = provider.crearCanal.bind(provider);
    vi.spyOn(provider, 'crearCanal').mockImplementation(async (id) => {
      db.respuestasPerdidas.add('live_canales.insert');
      db.fallos.add('live_canales.select');
      return crear(id);
    });
    const eliminar = vi.spyOn(provider, 'eliminarCanal');
    expect(await prepararCanalLive(ID)).toEqual({ ok: false, error: 'No pudimos preparar la transmisión. Intentá de nuevo.' });
    expect(eliminar).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith('[lives] revisar a mano en IVS:', `remata-live-${ID}`);
  });

  it('un insert que confirma tarde nunca deja la clave de un canal eliminado', async () => {
    db.tardios.add('live_canales.insert');
    const eliminar = vi.spyOn(provider, 'eliminarCanal');
    expect(await prepararCanalLive(ID)).toMatchObject({ ok: false });
    db.tardios.clear();
    db.confirmarTardios();
    expect(await prepararCanalLive(ID)).toEqual(CREDENCIALES);
    expect(eliminar).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith('[lives] revisar a mano en IVS:', `remata-live-${ID}`);
  });

  it('un 23505 con la fila propia no elimina el canal', async () => {
    db.repetidos.add('live_canales.insert');
    const eliminar = vi.spyOn(provider, 'eliminarCanal');
    expect(await prepararCanalLive(ID)).toEqual(CREDENCIALES);
    expect(eliminar).not.toHaveBeenCalled();
    expect(canales()).toHaveLength(1);
  });

  it('un borrado colgado del canal duplicado no frena la respuesta', async () => {
    vi.useFakeTimers();
    vi.spyOn(provider, 'eliminarCanal').mockReturnValue(new Promise<void>(() => {}));
    const ambas = vi.fn();
    void Promise.all([prepararCanalLive(ID), prepararCanalLive(ID)]).then(ambas);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(ambas).toHaveBeenCalledWith([CREDENCIALES, CREDENCIALES]);
  });

  it('sin configuración de video devuelve un error sin detalles', async () => {
    mocks.provider.mockImplementation(() => { throw new LiveVideoError('Configuración de IVS incompleta.'); });
    expect(await prepararCanalLive(ID)).toEqual({ ok: false, error: 'No pudimos preparar la transmisión. Intentá de nuevo.' });
    expect(console.error).toHaveBeenCalledWith('[lives] preparar canal:', 'Configuración de IVS incompleta.');
  });
});

describe('finalizarLive', () => {
  beforeEach(() => montar({ estado: 'en_vivo', canales: [CANAL] }));

  it('finaliza como el usuario y luego detiene y elimina el canal', async () => {
    const detener = vi.spyOn(provider, 'detenerStream');
    expect(await finalizarLive(ID)).toEqual({ ok: true, canalPendiente: false });
    expect(mocks.rpc).toHaveBeenCalledWith('finalizar_live', { p_live_id: ID });
    expect(detener).toHaveBeenCalledWith('arn-1');
    expect(canales()).toEqual([]);
  });

  it('con IVS colgado responde en 10 s y deja el canal pendiente', async () => {
    vi.useFakeTimers();
    vi.spyOn(provider, 'detenerStream').mockReturnValue(new Promise<void>(() => {}));
    const respuesta = vi.fn();
    void finalizarLive(ID).then(respuesta);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(respuesta).toHaveBeenCalledWith({ ok: true, canalPendiente: true });
    expect(canales()).toHaveLength(1);
  });

  it('queda finalizado aunque falle el proveedor, y se puede reintentar', async () => {
    vi.spyOn(provider, 'eliminarCanal').mockRejectedValueOnce(new LiveVideoError('IVS: DeleteChannel falló (X).'));
    expect(await finalizarLive(ID)).toEqual({ ok: true, canalPendiente: true });
    expect(live()?.estado).toBe('finalizado');
    expect(canales()).toHaveLength(1);
    mocks.rpc.mockResolvedValue({ data: { ok: false, codigo: 'ESTADO_LIVE', error: 'Este live ya finalizó.' }, error: null });
    expect(await finalizarLive(ID)).toEqual({ ok: true, canalPendiente: false });
    expect(canales()).toEqual([]);
  });

  it('sin configuración de video igual finaliza', async () => {
    mocks.provider.mockImplementation(() => { throw new LiveVideoError('Configuración de IVS incompleta.'); });
    expect(await finalizarLive(ID)).toEqual({ ok: true, canalPendiente: true });
    expect(live()?.estado).toBe('finalizado');
  });

  it.each([
    [{ data: { ok: false, codigo: 'LIVE_NO_ENCONTRADO', error: 'Live no encontrado.' }, error: null }, 'Live no encontrado.'],
    [{ data: null, error: { message: 'offline' } }, 'No pudimos finalizar el live. Intentá de nuevo.'],
  ])('si la RPC rechaza (%o) no toca el canal', async (respuesta, error) => {
    mocks.rpc.mockResolvedValue(respuesta);
    const detener = vi.spyOn(provider, 'detenerStream');
    expect(await finalizarLive(ID)).toEqual({ ok: false, error });
    expect(detener).not.toHaveBeenCalled();
    expect(canales()).toHaveLength(1);
  });

  it('de un error de la base registra solo el código', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '57014', message: 'detalle interno' } });
    await finalizarLive(ID);
    expect(console.error).toHaveBeenCalledWith('[lives] finalizar_live:', 'Error 57014');
  });

  it('sin sesión o con id inválido no llama a la RPC', async () => {
    expect(await finalizarLive('x')).toEqual({ ok: false, error: 'Live no encontrado.' });
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await finalizarLive(ID)).toEqual({ ok: false, error: 'Necesitás iniciar sesión.' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
