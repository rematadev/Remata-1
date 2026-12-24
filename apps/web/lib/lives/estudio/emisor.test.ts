import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearEmisorIvs, crearEmisorSimulado, NavegadorNoSoportado, type SdkEmision } from './emisor';

const stream = {} as MediaStream;
const medios = { video: stream, audio: stream, ancho: 1280, alto: 720 };
const credenciales = { ingestEndpoint: 'abc.global-contribute.live-video.net', streamKey: 'sk_secreta' };

function sdkFalso({ soportado = true, resultado = undefined as unknown, conecta = true } = {}) {
  let estado = 'new';
  let oyente: (e: string) => void = () => {};
  const cliente = {
    addVideoInputDevice: vi.fn(async () => {}),
    addAudioInputDevice: vi.fn(async () => {}),
    removeVideoInputDevice: vi.fn(),
    removeAudioInputDevice: vi.fn(),
    updateVideoDeviceComposition: vi.fn(),
    on: vi.fn((_e: string, fn: (e: string) => void) => { oyente = fn; }),
    getConnectionState: () => estado,
    startBroadcast: vi.fn(async () => {
      if (conecta && !resultado) emitir('connected');
      return resultado;
    }),
    stopBroadcast: vi.fn(),
    delete: vi.fn(),
  };
  const emitir = (e: string) => { estado = e; oyente(e); };
  const sdk: SdkEmision = {
    isSupported: () => soportado,
    create: vi.fn(() => cliente),
    BASIC_PORTRAIT: { maxResolution: { width: 480, height: 852 }, maxFramerate: 30, maxBitrate: 1500 },
    BroadcastClientEvents: { CONNECTION_STATE_CHANGE: 'connectionStateChange' },
  };
  return { sdk, cliente, emitir };
}

afterEach(() => vi.useRealTimers());

describe('emisor IVS', () => {
  it('emite 9:16 con el preset BASIC_PORTRAIT y la cámara recortada', async () => {
    const { sdk, cliente } = sdkFalso();
    await crearEmisorIvs(async () => sdk)(() => {}).iniciar(credenciales, medios);
    expect(sdk.create).toHaveBeenCalledWith({ streamConfig: sdk.BASIC_PORTRAIT, ingestEndpoint: credenciales.ingestEndpoint });
    expect(cliente.addVideoInputDevice).toHaveBeenCalledWith(stream, 'camara', { index: 0, x: -517, y: 0, width: 1515, height: 852 });
    expect(cliente.addAudioInputDevice).toHaveBeenCalledWith(stream, 'microfono');
    expect(cliente.startBroadcast).toHaveBeenCalledWith('sk_secreta');
  });

  it('no se considera conectado hasta que el estado es connected', async () => {
    const { sdk, emitir } = sdkFalso({ conecta: false });
    let listo = false;
    const promesa = crearEmisorIvs(async () => sdk)(() => {}).iniciar(credenciales, medios).then(() => { listo = true; });
    await new Promise((r) => setTimeout(r, 0));
    expect(listo).toBe(false);
    emitir('connected');
    await promesa;
    expect(listo).toBe(true);
  });

  it('falla si startBroadcast devuelve un error, sin escribir la clave', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sdk, cliente } = sdkFalso({ resultado: { name: 'BroadcastError', message: 'sk_secreta' } });
    await expect(crearEmisorIvs(async () => sdk)(() => {}).iniciar(credenciales, medios)).rejects.toThrow();
    expect(cliente.delete).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('sk_secreta');
    log.mockRestore();
  });

  it('falla si no conecta a tiempo', async () => {
    const { sdk, cliente } = sdkFalso({ conecta: false });
    await expect(crearEmisorIvs(async () => sdk, 5)(() => {}).iniciar(credenciales, medios)).rejects.toThrow();
    expect(cliente.delete).toHaveBeenCalled();
  });

  it('avisa una sola vez cuando se cae la conexión, y no al destruirlo', async () => {
    const { sdk, emitir } = sdkFalso();
    const alCaer = vi.fn();
    const emisor = crearEmisorIvs(async () => sdk)(alCaer);
    await emisor.iniciar(credenciales, medios);
    emitir('disconnected');
    emitir('failed');
    expect(alCaer).toHaveBeenCalledTimes(1);

    const otro = sdkFalso();
    const alCaerOtro = vi.fn();
    const segundo = crearEmisorIvs(async () => otro.sdk)(alCaerOtro);
    await segundo.iniciar(credenciales, medios);
    segundo.destruir();
    otro.emitir('closed');
    expect(otro.cliente.stopBroadcast).toHaveBeenCalled();
    expect(otro.cliente.delete).toHaveBeenCalled();
    expect(alCaerOtro).not.toHaveBeenCalled();
  });

  it('no emite si lo destruyen mientras agrega la cámara', async () => {
    const { sdk, cliente } = sdkFalso();
    const emisor = crearEmisorIvs(async () => sdk)(() => {});
    cliente.addVideoInputDevice.mockImplementationOnce(async () => emisor.destruir());
    await expect(emisor.iniciar(credenciales, medios)).rejects.toThrow();
    expect(cliente.startBroadcast).not.toHaveBeenCalled();
  });

  it('falla si la conexión se cae antes de terminar de conectar', async () => {
    const { sdk, cliente, emitir } = sdkFalso();
    cliente.startBroadcast.mockImplementationOnce(async () => {
      emitir('connected');
      emitir('disconnected');
      return undefined;
    });
    await expect(crearEmisorIvs(async () => sdk)(() => {}).iniciar(credenciales, medios)).rejects.toThrow();
  });

  it('no emite si el navegador no está soportado', async () => {
    const { sdk } = sdkFalso({ soportado: false });
    await expect(crearEmisorIvs(async () => sdk)(() => {}).iniciar(credenciales, medios)).rejects.toBeInstanceOf(NavegadorNoSoportado);
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it('sigue con lo que quede si se pierde la cámara o el micrófono', async () => {
    const { sdk, cliente } = sdkFalso();
    const emisor = crearEmisorIvs(async () => sdk)(() => {});
    await emisor.iniciar(credenciales, medios);
    vi.clearAllMocks();
    await emisor.cambiarMedios({ ...medios, video: null });
    expect(cliente.removeVideoInputDevice).toHaveBeenCalledWith('camara');
    expect(cliente.addVideoInputDevice).not.toHaveBeenCalled();
    expect(cliente.addAudioInputDevice).toHaveBeenCalledWith(stream, 'microfono');
    emisor.encuadrar(1280, 720);
    expect(cliente.updateVideoDeviceComposition).not.toHaveBeenCalled();
    await emisor.cambiarMedios({ ...medios, audio: null });
    expect(cliente.removeVideoInputDevice).toHaveBeenCalledTimes(1);
    expect(cliente.addVideoInputDevice).toHaveBeenCalled();
    expect(cliente.stopBroadcast).not.toHaveBeenCalled();
  });

  it('cambia de cámara y reencuadra sin cortar la emisión', async () => {
    const { sdk, cliente } = sdkFalso();
    const emisor = crearEmisorIvs(async () => sdk)(() => {});
    await emisor.iniciar(credenciales, medios);
    await emisor.cambiarMedios({ ...medios, ancho: 480, alto: 852 });
    expect(cliente.removeVideoInputDevice).toHaveBeenCalledWith('camara');
    expect(cliente.removeAudioInputDevice).toHaveBeenCalledWith('microfono');
    expect(cliente.addVideoInputDevice).toHaveBeenLastCalledWith(stream, 'camara', { index: 0, x: 0, y: 0, width: 480, height: 852 });
    emisor.encuadrar(1280, 720);
    expect(cliente.updateVideoDeviceComposition).toHaveBeenCalledWith('camara', { index: 0, x: -517, y: 0, width: 1515, height: 852 });
    expect(cliente.stopBroadcast).not.toHaveBeenCalled();
  });
});

describe('emisor simulado', () => {
  it('conecta sin red externa y se cae al quedar sin conexión', async () => {
    const alCaer = vi.fn();
    const emisor = crearEmisorSimulado(alCaer);
    await emisor.iniciar({ ingestEndpoint: 'mock.ingest.invalid', streamKey: 'k' }, medios);
    window.dispatchEvent(new Event('offline'));
    expect(alCaer).toHaveBeenCalledTimes(1);
    emisor.destruir();
    window.dispatchEvent(new Event('offline'));
    expect(alCaer).toHaveBeenCalledTimes(1);
  });
  it('no conecta sin conexión', async () => {
    const enLinea = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await expect(crearEmisorSimulado(() => {}).iniciar({ ingestEndpoint: 'x.invalid', streamKey: 'k' }, medios)).rejects.toThrow();
    enLinea.mockRestore();
  });
});
