import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearEmision, type EstadoEmision } from './emision';
import type { CrearEmisor, Medios } from './emisor';
import type { Live } from './types';

const medios = { video: {}, audio: {}, ancho: 480, alto: 852 } as Medios;
const live = (estado: Live['estado']) => ({ id: 'l1', estado }) as Live;

function armar({ estado = 'preparando' as Live['estado'], conexiones = [] as (boolean | Promise<void>)[] } = {}) {
  const fases: EstadoEmision[] = [];
  const orden: string[] = [];
  let actual = estado;
  let caer = () => {};
  const emisores: { destruir: ReturnType<typeof vi.fn> }[] = [];
  const crearEmisor: CrearEmisor = (alCaer) => {
    caer = alCaer;
    const emisor = {
      iniciar: vi.fn(async () => {
        const conexion = conexiones.shift();
        if (conexion === false) throw new Error('sin red');
        await conexion;
        orden.push('video conectado');
      }),
      cambiarMedios: vi.fn(async () => {}),
      encuadrar: vi.fn(),
      destruir: vi.fn(),
    };
    emisores.push(emisor);
    return emisor;
  };
  const fuente = {
    prepararCanal: vi.fn(async () => ({ ok: true as const, ingestEndpoint: 'x.invalid', streamKey: 'k' })),
    iniciar: vi.fn(async () => { orden.push('iniciar_live'); actual = 'en_vivo'; return { ok: true as const }; }),
    obtener: vi.fn(async (): Promise<Live | null> => live(actual)),
  };
  const emision = crearEmision({
    liveId: 'l1', fuente, crearEmisor, medios: () => medios,
    alCambiar: (e) => fases.push(e), esperas: [1, 1],
  });
  return { emision, fuente, fases, orden, emisores, caer: () => caer(), nombres: () => fases.map((f) => f.fase) };
}

afterEach(() => vi.useRealTimers());

describe('emisión', () => {
  it('pone el live al aire en la base recién con el video conectado', async () => {
    const t = armar();
    expect(await t.emision.comenzar()).toBe(true);
    expect(t.orden).toEqual(['video conectado', 'iniciar_live']);
    expect(t.nombres()).toEqual(['conectando', 'al_aire']);
  });

  it('si el video no conecta, el live no sale al aire', async () => {
    const t = armar({ conexiones: [false] });
    expect(await t.emision.comenzar()).toBe(false);
    expect(t.fuente.iniciar).not.toHaveBeenCalled();
    expect(t.nombres()).toEqual(['conectando', 'fallo']);
    expect(t.emisores[0].destruir).toHaveBeenCalled();
  });

  it('retoma un live que ya estaba al aire sin volver a iniciarlo, con el mismo canal', async () => {
    const t = armar({ estado: 'en_vivo' });
    expect(await t.emision.comenzar()).toBe(true);
    expect(t.fuente.prepararCanal).toHaveBeenCalledWith('l1');
    expect(t.fuente.iniciar).not.toHaveBeenCalled();
  });

  it('muestra el error del servidor al preparar el canal', async () => {
    const t = armar();
    t.fuente.prepararCanal.mockResolvedValueOnce({ ok: false, error: 'Este live ya finalizó.' } as never);
    expect(await t.emision.comenzar()).toBe(false);
    expect(t.fases.at(-1)).toEqual({ fase: 'fallo', error: 'Este live ya finalizó.' });
  });

  it('si iniciar_live falla, corta el video', async () => {
    const t = armar();
    t.fuente.iniciar.mockResolvedValueOnce({ ok: false, codigo: 'X', error: 'No se pudo.' } as never);
    expect(await t.emision.comenzar()).toBe(false);
    expect(t.emisores[0].destruir).toHaveBeenCalled();
    expect(t.fases.at(-1)).toEqual({ fase: 'fallo', error: 'No se pudo.' });
  });

  it('reconecta solo cuando se cae la conexión', async () => {
    vi.useFakeTimers();
    const t = armar({ conexiones: [true, false, true] });
    await t.emision.comenzar();
    t.caer();
    await vi.advanceTimersByTimeAsync(10);
    expect(t.nombres()).toEqual(['conectando', 'al_aire', 'reconectando', 'al_aire']);
    expect(t.emisores).toHaveLength(3);
    expect(t.emisores[0].destruir).toHaveBeenCalled();
    expect(t.fuente.iniciar).toHaveBeenCalledTimes(1);
  });

  it('después de agotar los intentos deja reintentar a mano', async () => {
    vi.useFakeTimers();
    const t = armar({ conexiones: [true, false, false] });
    await t.emision.comenzar();
    t.caer();
    await vi.advanceTimersByTimeAsync(10);
    expect(t.fases.at(-1)?.fase).toBe('fallo');
    expect(await t.emision.comenzar()).toBe(true);
  });

  it('si el live ya no está abierto al caerse, termina y no vuelve a emitir', async () => {
    vi.useFakeTimers();
    for (const vigente of [live('finalizado'), null]) {
      const t = armar();
      await t.emision.comenzar();
      t.fuente.obtener.mockResolvedValue(vigente);
      t.caer();
      await vi.advanceTimersByTimeAsync(10);
      expect(t.fases.at(-1)?.fase).toBe('terminada');
      expect(t.emisores).toHaveLength(1);
    }
  });

  it('detener corta el video y cancela la reconexión pendiente', async () => {
    vi.useFakeTimers();
    const t = armar();
    await t.emision.comenzar();
    t.caer();
    t.emision.detener();
    await vi.advanceTimersByTimeAsync(10);
    expect(t.emisores).toHaveLength(1);
    expect(t.fases.at(-1)?.fase).toBe('inactiva');
  });

  it('si la conexión se cae mientras el live sale al aire, reconecta', async () => {
    vi.useFakeTimers();
    const t = armar();
    const iniciar = t.fuente.iniciar.getMockImplementation()!;
    t.fuente.iniciar.mockImplementationOnce(async () => {
      t.caer();
      return iniciar();
    });
    expect(await t.emision.comenzar()).toBe(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(t.nombres()).toEqual(['conectando', 'al_aire', 'reconectando', 'al_aire']);
    expect(t.emisores).toHaveLength(2);
    expect(t.emisores[1].destruir).not.toHaveBeenCalled();
  });

  it('un intento detenido que falla tarde no corta la transmisión nueva', async () => {
    let rechazar!: (e: Error) => void;
    const t = armar({ conexiones: [new Promise<void>((_r, reject) => { rechazar = reject; })] });
    const vieja = t.emision.comenzar();
    await vi.waitFor(() => expect(t.emisores).toHaveLength(1));
    t.emision.detener();
    expect(await t.emision.comenzar()).toBe(true);
    rechazar(new Error('sin red'));
    expect(await vieja).toBe(false);
    expect(t.emisores[1].destruir).not.toHaveBeenCalled();
    expect(t.fases.at(-1)?.fase).toBe('al_aire');
  });

  it('detener mientras conecta no deja el live al aire', async () => {
    const t = armar();
    const promesa = t.emision.comenzar();
    t.emision.detener();
    expect(await promesa).toBe(false);
    expect(t.fuente.iniciar).not.toHaveBeenCalled();
    expect(t.emisores.every((e) => e.destruir.mock.calls.length > 0)).toBe(true);
  });
});
