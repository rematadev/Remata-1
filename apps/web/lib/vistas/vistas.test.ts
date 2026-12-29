import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Llamada = { p_tipo: string; p_ids: string[]; p_visitante: string };

const { rpc, cliente } = vi.hoisted(() => {
  const rpc = vi.fn();
  return { rpc, cliente: vi.fn<() => { rpc: typeof rpc } | null>(() => ({ rpc })) };
});
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: cliente }));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const llamadas = () => rpc.mock.calls.map((c) => c[1] as Llamada);
const pestana = (estado: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => estado });
  document.dispatchEvent(new Event('visibilitychange'));
};

let observadores: Observador[] = [];
class Observador {
  elementos = new Set<Element>();
  constructor(private fn: IntersectionObserverCallback, readonly opciones?: IntersectionObserverInit) {
    observadores.push(this);
  }
  observe(el: Element) { this.elementos.add(el); }
  unobserve(el: Element) { this.elementos.delete(el); }
  disconnect() { this.elementos.clear(); }
  ver(target: Element, intersectionRatio: number) {
    this.fn([{ target, intersectionRatio, isIntersecting: intersectionRatio > 0 } as IntersectionObserverEntry], this as never);
  }
}

const cargar = () => import('./vistas');

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
  cliente.mockReset().mockReturnValue({ rpc });
  localStorage.clear();
  observadores = [];
  vi.stubGlobal('IntersectionObserver', Observador);
  pestana('visible');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('mirar', () => {
  it('registra recién a los 3 segundos seguidos', async () => {
    const { mirar } = await cargar();
    mirar('live', 'a');
    await vi.advanceTimersByTimeAsync(2999);
    expect(rpc).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]![0]).toBe('registrar_vistas');
    expect(llamadas()[0]).toEqual({ p_tipo: 'live', p_ids: ['a'], p_visitante: expect.stringMatching(UUID) });
  });

  it('salir antes de los 3 segundos vuelve a empezar la cuenta', async () => {
    const { mirar } = await cargar();
    mirar('live', 'a')();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('con la pestaña oculta no cuenta, y al volver empieza de cero', async () => {
    const { mirar } = await cargar();
    mirar('subasta', 'a');
    await vi.advanceTimersByTimeAsync(2000);
    pestana('hidden');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(rpc).not.toHaveBeenCalled();
    pestana('visible');
    await vi.advanceTimersByTimeAsync(2999);
    expect(rpc).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('junta lo visto a la vez, por tipo, y no repite en la sesión de la página', async () => {
    const { mirar } = await cargar();
    mirar('subasta', 'a');
    await vi.advanceTimersByTimeAsync(200);
    mirar('subasta', 'b');
    mirar('subasta', 'a');
    mirar('live', 'c');
    await vi.advanceTimersByTimeAsync(5000);
    expect(llamadas().map((l) => [l.p_tipo, l.p_ids])).toEqual([['subasta', ['a', 'b']], ['live', ['c']]]);
    mirar('subasta', 'a');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('parte en pedidos de hasta 50', async () => {
    const { mirar } = await cargar();
    for (let i = 0; i < 51; i += 1) mirar('subasta', `id-${i}`);
    await vi.advanceTimersByTimeAsync(5000);
    expect(llamadas().map((l) => l.p_ids.length)).toEqual([50, 1]);
  });

  it.each([
    ['devuelve error', () => rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } })],
    ['se rechaza', () => rpc.mockRejectedValueOnce(new Error('sin red'))],
  ])('si el pedido %s no avisa ni insiste, y reintenta cuando se vuelve a ver', async (_, fallar) => {
    const consola = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')];
    fallar();
    const { mirar } = await cargar();
    mirar('live', 'a');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(rpc).toHaveBeenCalledTimes(1);
    mirar('live', 'a');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rpc).toHaveBeenCalledTimes(2);
    for (const c of consola) expect(c).not.toHaveBeenCalled();
  });

  it('sin Supabase o en modo mock no manda nada', async () => {
    cliente.mockReturnValue(null);
    const { mirar } = await cargar();
    mirar('live', 'a');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rpc).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('el visitante se guarda en el navegador y se reusa', async () => {
    const primero = await cargar();
    primero.mirar('live', 'a');
    await vi.advanceTimersByTimeAsync(5000);
    vi.resetModules();
    const segundo = await cargar();
    segundo.mirar('live', 'b');
    await vi.advanceTimersByTimeAsync(5000);
    expect(llamadas()[1]!.p_visitante).toBe(llamadas()[0]!.p_visitante);
  });

  it('un valor guardado que no sirve se reemplaza', async () => {
    localStorage.setItem('remata.visitante', 'cualquiera');
    const { mirar } = await cargar();
    mirar('live', 'a');
    await vi.advanceTimersByTimeAsync(5000);
    expect(llamadas()[0]!.p_visitante).toMatch(UUID);
  });

  it('con el almacenamiento bloqueado usa uno en memoria', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    const { mirar } = await cargar();
    mirar('live', 'a');
    await vi.advanceTimersByTimeAsync(5000);
    mirar('live', 'b');
    await vi.advanceTimersByTimeAsync(5000);
    expect(llamadas()[0]!.p_visitante).toMatch(UUID);
    expect(llamadas()[1]!.p_visitante).toBe(llamadas()[0]!.p_visitante);
  });
});

describe('observarTarjeta', () => {
  it('usa un solo observador y cuenta con al menos la mitad a la vista', async () => {
    const { observarTarjeta } = await cargar();
    const [a, b] = [document.createElement('a'), document.createElement('a')];
    observarTarjeta(a, 'subasta', 'a');
    observarTarjeta(b, 'subasta', 'b');
    expect(observadores).toHaveLength(1);
    const obs = observadores[0]!;
    expect(obs.opciones?.threshold).toBe(0.5);
    obs.ver(a, 0.5);
    obs.ver(b, 0.3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(llamadas().flatMap((l) => l.p_ids)).toEqual(['a']);
  });

  it('salir de la pantalla vuelve a empezar, y volver a avisar no reinicia la cuenta', async () => {
    const { observarTarjeta } = await cargar();
    const a = document.createElement('a');
    observarTarjeta(a, 'subasta', 'a');
    const obs = observadores[0]!;
    obs.ver(a, 1);
    await vi.advanceTimersByTimeAsync(2000);
    obs.ver(a, 0.4);
    await vi.advanceTimersByTimeAsync(5000);
    expect(rpc).not.toHaveBeenCalled();
    obs.ver(a, 0.6);
    await vi.advanceTimersByTimeAsync(2000);
    obs.ver(a, 1);
    await vi.advanceTimersByTimeAsync(1600);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('al desmontar corta la cuenta y suelta el observador', async () => {
    const { observarTarjeta } = await cargar();
    const a = document.createElement('a');
    const soltar = observarTarjeta(a, 'subasta', 'a');
    const obs = observadores[0]!;
    obs.ver(a, 1);
    soltar();
    expect(obs.elementos.size).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(rpc).not.toHaveBeenCalled();
    observarTarjeta(a, 'subasta', 'a');
    expect(observadores).toHaveLength(2);
  });

  it('sin IntersectionObserver no hace nada', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const { observarTarjeta } = await cargar();
    expect(() => observarTarjeta(document.createElement('a'), 'subasta', 'a')()).not.toThrow();
  });
});
