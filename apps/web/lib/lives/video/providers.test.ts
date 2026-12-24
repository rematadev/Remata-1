// @vitest-environment node
import {
  CreateChannelCommand,
  DeleteChannelCommand,
  GetChannelCommand,
  StopStreamCommand,
} from '@aws-sdk/client-ivs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLiveVideoProvider, LIMITES_IVS } from './index';
import { IvsLiveVideoProvider } from './ivs-provider';
import { MockLiveVideoProvider } from './mock-provider';

vi.mock('server-only', () => ({}));
const IVS_ENV = { IVS_ACCESS_KEY_ID: 'id-de-prueba', IVS_SECRET_ACCESS_KEY: 'secreto-de-prueba' };
const ARN = 'arn:aws:ivs:us-east-1:000000000000:channel/abc';

function errorAws(name: string) {
  return Object.assign(new Error(`fallo en ${ARN}`), { name });
}

function ivsFalso(...respuestas: unknown[]) {
  const send = vi.fn(async () => {
    const respuesta = respuestas.shift() ?? {};
    if (respuesta instanceof Error) throw respuesta;
    return respuesta;
  });
  const esperar = vi.fn(async () => {});
  const comandos = () => (send.mock.calls as unknown as [{ input: unknown }][]).map(([c]) => c);
  return { send, esperar, comandos, provider: new IvsLiveVideoProvider({ send }, esperar) };
}

const CANAL_IVS = {
  channel: { arn: ARN, ingestEndpoint: 'abc.ingest.test', playbackUrl: 'https://play.test/abc.m3u8' },
  streamKey: { value: 'sk_prueba' },
};

describe('MockLiveVideoProvider', () => {
  it('crea canales deterministas y distintos por intento', async () => {
    const provider = new MockLiveVideoProvider();
    expect(provider.nombre).toBe('mock');
    expect(await provider.crearCanal('l1')).toEqual({
      channelArn: 'mock-canal-l1-1',
      ingestEndpoint: 'mock.ingest.invalid',
      streamKey: 'mock-stream-key-l1-1',
      playbackUrl: 'https://mock.playback.invalid/mock-canal-l1-1.m3u8',
    });
    expect((await provider.crearCanal('l1')).channelArn).toBe('mock-canal-l1-2');
    expect((await new MockLiveVideoProvider().crearCanal('l1')).channelArn).toBe('mock-canal-l1-1');
  });

  it('consulta el playback y detiene o elimina sin fallar', async () => {
    const provider = new MockLiveVideoProvider();
    expect(await provider.obtenerPlaybackUrl('mock-canal-l1-1')).toBe(
      'https://mock.playback.invalid/mock-canal-l1-1.m3u8',
    );
    await expect(provider.detenerStream('desconocido')).resolves.toBeUndefined();
    await expect(provider.eliminarCanal('desconocido')).resolves.toBeUndefined();
  });
});

describe('IvsLiveVideoProvider', () => {
  it('crea un canal BASIC de baja latencia', async () => {
    const { provider, comandos } = ivsFalso(CANAL_IVS);
    expect(await provider.crearCanal('l1')).toEqual({
      channelArn: ARN,
      ingestEndpoint: 'abc.ingest.test',
      streamKey: 'sk_prueba',
      playbackUrl: 'https://play.test/abc.m3u8',
    });
    expect(comandos()[0]).toBeInstanceOf(CreateChannelCommand);
    expect(comandos()[0]?.input).toEqual({
      name: 'remata-live-l1',
      type: 'BASIC',
      latencyMode: 'LOW',
    });
  });

  it('una respuesta incompleta elimina el canal creado y falla', async () => {
    const { provider, comandos } = ivsFalso({ channel: { arn: ARN } });
    await expect(provider.crearCanal('l1')).rejects.toThrow('IVS: CreateChannel devolvió una respuesta incompleta.');
    expect(comandos()[1]).toBeInstanceOf(DeleteChannelCommand);
  });

  it('si tampoco puede eliminar el canal incompleto, avisa cuál borrar', async () => {
    const { provider } = ivsFalso({ channel: { arn: ARN } }, errorAws('AccessDeniedException'));
    await expect(provider.crearCanal('l1')).rejects.toThrow(/respuesta incompleta\. Borrar a mano remata-live-l1\.$/);
  });

  it('un fallo de AWS no expone sus valores', async () => {
    const { provider } = ivsFalso(errorAws('AccessDeniedException'));
    const error = await provider.crearCanal('l1').catch((e: Error) => e);
    expect(error).toMatchObject({ name: 'LiveVideoError', message: 'IVS: CreateChannel falló (AccessDeniedException). Revisar remata-live-l1.' });
    expect(error).not.toHaveProperty('cause');
  });

  it('consulta la URL de playback', async () => {
    const { provider, comandos } = ivsFalso(CANAL_IVS);
    expect(await provider.obtenerPlaybackUrl(ARN)).toBe('https://play.test/abc.m3u8');
    expect(comandos()[0]).toBeInstanceOf(GetChannelCommand);
    expect(comandos()[0]?.input).toEqual({ arn: ARN });
  });

  it('detiene el stream y elimina el canal', async () => {
    const { provider, comandos } = ivsFalso();
    await provider.detenerStream(ARN);
    await provider.eliminarCanal(ARN);
    expect(comandos()[0]).toBeInstanceOf(StopStreamCommand);
    expect(comandos()[0]?.input).toEqual({ channelArn: ARN });
    expect(comandos()[1]).toBeInstanceOf(DeleteChannelCommand);
    expect(comandos()[1]?.input).toEqual({ arn: ARN });
  });

  it.each(['ChannelNotBroadcasting', 'ResourceNotFoundException'])('detener ignora %s', async (nombre) => {
    const { provider } = ivsFalso(errorAws(nombre));
    await expect(provider.detenerStream(ARN)).resolves.toBeUndefined();
  });

  it('eliminar ignora un canal inexistente', async () => {
    const { provider } = ivsFalso(errorAws('ResourceNotFoundException'));
    await expect(provider.eliminarCanal(ARN)).resolves.toBeUndefined();
  });

  it('eliminar reintenta mientras el canal sigue transmitiendo', async () => {
    const { provider, send, esperar } = ivsFalso(errorAws('ConflictException'), {});
    await provider.eliminarCanal(ARN);
    expect(send).toHaveBeenCalledTimes(2);
    expect(esperar).toHaveBeenCalledTimes(1);
  });

  it('eliminar se rinde al tercer conflicto', async () => {
    const conflicto = () => errorAws('ConflictException');
    const { provider, send } = ivsFalso(conflicto(), conflicto(), conflicto());
    await expect(provider.eliminarCanal(ARN)).rejects.toThrow('IVS: DeleteChannel falló (ConflictException).');
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('otro fallo al detener se informa', async () => {
    const { provider } = ivsFalso(errorAws('ThrottlingException'));
    await expect(provider.detenerStream(ARN)).rejects.toThrow('IVS: StopStream falló (ThrottlingException).');
  });
});

describe('límites de tiempo del cliente IVS', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each<[string, (respuesta: ServerResponse) => void]>([
    ['no responde', () => {}],
    ['deja la respuesta a medias', (r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.write('{'); }],
  ])('si IVS %s, la llamada falla en vez de colgarse', async (_nombre, responder) => {
    const servidor = createServer((_req, res) => responder(res));
    await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo));
    vi.stubEnv('AWS_ENDPOINT_URL_IVS', `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`);
    const provider = getLiveVideoProvider(
      { LIVE_VIDEO_PROVIDER: 'ivs', ...IVS_ENV },
      { connectionTimeout: 200, requestTimeout: 200, socketTimeout: 200 },
    );
    try {
      await expect(provider.detenerStream(ARN)).rejects.toThrow(/^IVS: StopStream falló/);
    } finally {
      servidor.closeAllConnections();
      servidor.close();
    }
  }, 4000);

  it('un CreateChannel colgado llega una sola vez y nombra el canal', async () => {
    let pedidos = 0;
    // Solo el primer pedido se cuelga: un reintento crearía un segundo canal.
    const servidor = createServer((_req, res) => {
      pedidos += 1;
      if (pedidos === 1) return;
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(CANAL_IVS));
    });
    await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo));
    vi.stubEnv('AWS_ENDPOINT_URL_IVS', `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`);
    const provider = getLiveVideoProvider(
      { LIVE_VIDEO_PROVIDER: 'ivs', ...IVS_ENV },
      { connectionTimeout: 200, requestTimeout: 200, socketTimeout: 200 },
    );
    try {
      await expect(provider.crearCanal('l1')).rejects.toThrow(
        'IVS: CreateChannel falló (TimeoutError). Revisar remata-live-l1.',
      );
      expect(pedidos).toBe(1);
    } finally {
      servidor.closeAllConnections();
      servidor.close();
    }
  }, 4000);

  it('por defecto corta la conexión a los 3 s y el pedido a los 8 s', () => {
    expect(LIMITES_IVS).toEqual({ connectionTimeout: 3000, requestTimeout: 8000, socketTimeout: 8000 });
  });
});

describe('getLiveVideoProvider', () => {
  it.each(['development', 'test', undefined])('fuera de producción (%s) usa mock aun con claves', (NODE_ENV) => {
    expect(getLiveVideoProvider({ NODE_ENV, ...IVS_ENV })).toBeInstanceOf(MockLiveVideoProvider);
  });

  it('LIVE_VIDEO_PROVIDER=ivs con configuración usa IVS en us-east-1', async () => {
    const provider = getLiveVideoProvider({ LIVE_VIDEO_PROVIDER: 'ivs', ...IVS_ENV });
    expect(provider).toBeInstanceOf(IvsLiveVideoProvider);
    const { client } = provider as unknown as { client: { config: { region: () => Promise<string> } } };
    expect(await client.config.region()).toBe('us-east-1');
  });

  it('respeta IVS_REGION', async () => {
    const provider = getLiveVideoProvider({ LIVE_VIDEO_PROVIDER: 'ivs', IVS_REGION: 'us-west-2', ...IVS_ENV });
    const { client } = provider as unknown as { client: { config: { region: () => Promise<string> } } };
    expect(await client.config.region()).toBe('us-west-2');
  });

  it('en producción usa IVS por defecto', () => {
    expect(getLiveVideoProvider({ NODE_ENV: 'production', ...IVS_ENV })).toBeInstanceOf(IvsLiveVideoProvider);
  });

  it.each([
    [{}, 'IVS_ACCESS_KEY_ID, IVS_SECRET_ACCESS_KEY'],
    [{ IVS_ACCESS_KEY_ID: 'id' }, 'IVS_SECRET_ACCESS_KEY'],
    [{ IVS_SECRET_ACCESS_KEY: 's' }, 'IVS_ACCESS_KEY_ID'],
  ])('en producción con %o falla nombrando lo que falta', (env, faltan) => {
    expect(() => getLiveVideoProvider({ NODE_ENV: 'production', ...env })).toThrow(
      `Configuración de IVS incompleta: falta ${faltan}.`,
    );
  });

  it('en producción el mock está prohibido', () => {
    expect(() => getLiveVideoProvider({ NODE_ENV: 'production', LIVE_VIDEO_PROVIDER: 'mock' })).toThrow(
      'LIVE_VIDEO_PROVIDER=mock no está permitido en producción.',
    );
  });

  it('un valor desconocido falla', () => {
    expect(() => getLiveVideoProvider({ LIVE_VIDEO_PROVIDER: 'mux' })).toThrow(
      'LIVE_VIDEO_PROVIDER desconocido. Se esperaba "mock" o "ivs".',
    );
  });
});
