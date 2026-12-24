// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizarLive } from '@/lib/lives/actions';
import { crearFakeDb } from '@/lib/lives/fake-db';
import { MockLiveVideoProvider } from '@/lib/lives/video/mock-provider';
import { LiveVideoError } from '@/lib/lives/video/types';
import { middleware } from '@/middleware';
import * as route from './route';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ admin: vi.fn(), provider: vi.fn(), server: vi.fn(), sesion: vi.fn(), fotos: vi.fn() }));
vi.mock('@/lib/lives/carga-rapida/limpieza', () => ({ limpiarFotosHuerfanas: mocks.fotos }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: mocks.admin }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: mocks.server }));
vi.mock('@/lib/lives/video', () => ({ getLiveVideoProvider: mocks.provider }));
vi.mock('@/lib/supabase/middleware', () => ({ refreshAuthSession: mocks.sesion }));

const SECRETO = 'secreto-de-prueba-de-32-caracteres!!';
const ID = '11111111-1111-4111-8111-111111111111';
const URL_LIMPIEZA = 'http://web.test/api/lives/limpieza';

let db: ReturnType<typeof crearFakeDb>;
let provider: MockLiveVideoProvider;

const pedir = (authorization?: string) =>
  route.POST(new Request(URL_LIMPIEZA, { method: 'POST', headers: authorization ? { authorization } : {} }));
const canales = () => db.tablas.live_canales;

beforeEach(() => {
  db = crearFakeDb({
    lives: [{ id: ID, vendedor_id: 'v1', estado: 'finalizado', playback_url: null }],
    canales: [{ live_id: ID, channel_arn: 'mock-canal-1', stream_key: 'sk-secreta', ingest_endpoint: 'ingest' }],
  });
  provider = new MockLiveVideoProvider();
  mocks.admin.mockReturnValue(db);
  mocks.provider.mockReturnValue(provider);
  mocks.fotos.mockReset().mockResolvedValue({ ok: true, borradas: 3 });
  vi.stubEnv('LIVES_LIMPIEZA_SECRET', SECRETO);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('POST /api/lives/limpieza', () => {
  it('corre en Node y nunca se cachea', () => {
    expect(route.runtime).toBe('nodejs');
    expect(route.dynamic).toBe('force-dynamic');
  });

  it('con el secreto limpia y responde solo conteos', async () => {
    const respuesta = await pedir(`Bearer ${SECRETO}`);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('cache-control')).toBe('no-store');
    expect(await respuesta.json()).toEqual({ limpiados: 1, pendientes: 0 });
    expect(canales()).toEqual([]);
  });

  it.each([
    ['sin cabecera', undefined],
    ['sin Bearer', SECRETO],
    ['secreto distinto', `Bearer ${SECRETO.slice(0, -1)}?`],
    ['prefijo del secreto', `Bearer ${SECRETO.slice(0, 20)}`],
    ['secreto con agregado', `Bearer ${SECRETO}x`],
  ])('%s: 401 y no toca nada', async (_nombre, cabecera) => {
    const respuesta = await pedir(cabecera);
    expect(respuesta.status).toBe(401);
    expect(await respuesta.text()).toBe('');
    expect(canales()).toHaveLength(1);
  });

  it.each([undefined, '', 'corto'])('con la variable %o siempre rechaza', async (valor) => {
    vi.stubEnv('LIVES_LIMPIEZA_SECRET', valor);
    expect((await pedir(`Bearer ${valor ?? ''}`)).status).toBe(401);
    expect((await pedir(`Bearer ${SECRETO}`)).status).toBe(401);
    expect(canales()).toHaveLength(1);
  });

  it('un canal que falla queda pendiente', async () => {
    vi.spyOn(provider, 'eliminarCanal').mockRejectedValue(new LiveVideoError('IVS: DeleteChannel falló (X).'));
    expect(await (await pedir(`Bearer ${SECRETO}`)).json()).toEqual({ limpiados: 0, pendientes: 1 });
  });

  it('si no puede revisar responde 503', async () => {
    db.fallos.add('live_canales.select');
    const respuesta = await pedir(`Bearer ${SECRETO}`);
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({ limpiados: 0, pendientes: 0 });
  });

  it('limpia el canal que el vendedor restringido ya no puede limpiar con finalizarLive', async () => {
    mocks.server.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: { id: 'v1' } }, error: null }) },
      rpc: async () => ({ data: { ok: false, codigo: 'CUENTA_RESTRINGIDA', error: 'Tu cuenta está suspendida.' }, error: null }),
    });
    expect(await finalizarLive(ID)).toEqual({ ok: false, error: 'Tu cuenta está suspendida.' });
    expect(canales()).toHaveLength(1);
    await pedir(`Bearer ${SECRETO}`);
    expect(canales()).toEqual([]);
  });

  const pedirFotos = (body: string, authorization = `Bearer ${SECRETO}`) =>
    route.POST(new Request(URL_LIMPIEZA, { method: 'POST', body, headers: { authorization, 'content-type': 'application/json' } }));

  it('con tarea fotos limpia solo fotos y responde solo el conteo', async () => {
    const respuesta = await pedirFotos('{"tarea":"fotos"}');
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('cache-control')).toBe('no-store');
    expect(await respuesta.json()).toEqual({ borradas: 3 });
    expect(canales()).toHaveLength(1);
  });

  it('si las fotos fallan responde 503', async () => {
    mocks.fotos.mockResolvedValue({ ok: false });
    const respuesta = await pedirFotos('{"tarea":"fotos"}');
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({ borradas: 0 });
  });

  it('las fotos exigen el mismo secreto', async () => {
    expect((await pedirFotos('{"tarea":"fotos"}', 'Bearer otro')).status).toBe(401);
    expect(mocks.fotos).not.toHaveBeenCalled();
  });

  it.each(['', '{}', 'no es json', 'null', '{"tarea":"otra"}'])('con el cuerpo %o corta el video y no toca fotos', async (body) => {
    expect(await (await pedirFotos(body)).json()).toEqual({ limpiados: 1, pendientes: 0 });
    expect(mocks.fotos).not.toHaveBeenCalled();
  });

  it('el middleware deja pasar el pedido sin sesión y sin redirigir', async () => {
    const respuesta = new Response();
    mocks.sesion.mockResolvedValue({ hasSession: false, response: respuesta });
    expect(await middleware(new NextRequest(URL_LIMPIEZA, { method: 'POST' }))).toBe(respuesta);
  });
});
