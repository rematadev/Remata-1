import { describe, expect, it, vi } from 'vitest';
import { crearReproductorIvs, crearReproductorSimulado, esUrlSimulada } from './reproductor';

function opciones(url: string) {
  const video = document.createElement('video');
  return { url, video, silenciado: true, alCambiar: vi.fn(), alBloquearSonido: vi.fn() };
}

function sdkFalso(soportado = true) {
  const oyentes = new Map<string, () => void>();
  const player = {
    attachHTMLVideoElement: vi.fn(), setMuted: vi.fn(), load: vi.fn(), play: vi.fn(), delete: vi.fn(),
    addEventListener: vi.fn((e: string, fn: () => void) => oyentes.set(e, fn)),
  };
  const sdk = {
    isPlayerSupported: soportado,
    create: vi.fn(() => player),
    PlayerState: { PLAYING: 'Playing', ENDED: 'Ended', BUFFERING: 'Buffering' },
    PlayerEventType: { ERROR: 'PlayerError', AUDIO_BLOCKED: 'PlayerAudioBlocked', PLAYBACK_BLOCKED: 'PlayerPlaybackBlocked' },
  };
  return { sdk, player, oyentes, cargar: async () => sdk };
}
const turno = () => new Promise((r) => setTimeout(r, 0));

describe('reproductor', () => {
  it('reconoce las URL simuladas', () => {
    expect(esUrlSimulada('https://mock.playback.invalid/x.m3u8')).toBe(true);
    expect(esUrlSimulada('https://abc.us-east-1.playback.live-video.net/x.m3u8')).toBe(false);
  });

  it('el simulado carga, reproduce y falla si la URL lo pide', async () => {
    const bien = opciones('https://mock.playback.invalid/a.m3u8');
    crearReproductorSimulado(bien);
    await turno();
    expect(bien.alCambiar.mock.calls.map(([e]) => e)).toEqual(['cargando', 'reproduciendo']);

    const mal = opciones('https://mock.playback.invalid/error.m3u8');
    crearReproductorSimulado(mal);
    await turno();
    expect(mal.alCambiar).toHaveBeenLastCalledWith('error');
  });

  it('el de IVS arranca silenciado, avisa estados y se libera', async () => {
    const { sdk, player, oyentes, cargar } = sdkFalso();
    const o = opciones('https://play.test/a.m3u8');
    const r = crearReproductorIvs(cargar)(o);
    await turno();
    expect(sdk.create).toHaveBeenCalledWith({
      wasmWorker: `${window.location.origin}/ivs/amazon-ivs-wasmworker.min.js`,
      wasmBinary: `${window.location.origin}/ivs/amazon-ivs-wasmworker.min.wasm`,
    });
    expect(player.setMuted).toHaveBeenCalledWith(true);
    expect(player.load).toHaveBeenCalledWith(o.url);
    oyentes.get('Playing')!();
    expect(o.alCambiar).toHaveBeenLastCalledWith('reproduciendo');
    oyentes.get('PlayerAudioBlocked')!();
    expect(o.alBloquearSonido).toHaveBeenCalled();
    oyentes.get('PlayerError')!();
    expect(o.alCambiar).toHaveBeenLastCalledWith('error');
    r.silenciar(false);
    expect(player.setMuted).toHaveBeenLastCalledWith(false);
    r.destruir();
    expect(player.delete).toHaveBeenCalled();
  });

  it('el de IVS no crea nada si se destruyó antes de cargar, y avisa si no hay soporte', async () => {
    const a = sdkFalso();
    crearReproductorIvs(a.cargar)(opciones('https://play.test/a.m3u8')).destruir();
    await turno();
    expect(a.sdk.create).not.toHaveBeenCalled();

    const b = sdkFalso(false);
    const o = opciones('https://play.test/b.m3u8');
    crearReproductorIvs(b.cargar)(o);
    await turno();
    expect(o.alCambiar).toHaveBeenLastCalledWith('error');
  });
});
