import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearFuenteMock } from '@/lib/lives/feed/fuente-mock';
import type { CrearReproductor } from '@/lib/lives/feed/reproductor';
import { SesionPerdida } from '@/lib/lives/feed/types';
import { MOCK_LIVE_CASA } from '@/lib/mocks/lives';
import { LivesFeed } from './lives-feed';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Fuente = ReturnType<typeof crearFuenteMock>;

function montar(preparar: (f: Fuente, t: { t: number }) => void = () => {}) {
  const datos = new Map<string, string>();
  const tiempo = { t: 1_000_000 };
  const reloj = { ahora: () => tiempo.t, ajustar: () => {} };
  const fuente = crearFuenteMock({
    almacen: { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v) },
    ahora: () => tiempo.t,
    confirmarEnMs: 60_000,
  });
  const crearReproductor: CrearReproductor = () => ({ silenciar: () => {}, destruir: () => {} });
  preparar(fuente, tiempo);
  render(
    <LivesFeed userId="yo" ahoraServidor={tiempo.t} fuente={fuente} reloj={reloj}
      crearReproductor={crearReproductor} sincronizarReloj={async () => {}} />,
  );
  return { fuente, tiempo };
}

const valeria = () => screen.findByRole('region', { name: 'Live de Valeria Rojas' });
const volver = () => act(async () => void window.dispatchEvent(new Event('focus')));
const comprarSillon = async () =>
  fireEvent.click(within(await valeria()).getByRole('button', { name: 'Comprar Sillón tapizado azul' }));
const dialogoPago = () => screen.findByRole('dialog', { name: '¡Es tuyo! Pagalo ahora' });
const cancelar = (d: HTMLElement) => fireEvent(d, new Event('cancel', { cancelable: true }));

describe('el chat sigue al mensaje más nuevo', () => {
  async function chat() {
    const { fuente } = montar();
    const region = await valeria();
    await within(region).findByText('¿Tiene alguna mancha?');
    const lista = within(region).getByRole('list', { name: 'Chat' });
    Object.defineProperty(lista, 'scrollHeight', { get: () => 1000 });
    Object.defineProperty(lista, 'clientHeight', { get: () => 100 });
    let n = 0;
    const llegan = (cuantos: number) =>
      act(async () => {
        for (let i = 0; i < cuantos; i += 1) fuente.simular.recibirMensaje(MOCK_LIVE_CASA, `aviso ${(n += 1)}`, 'Ana P.');
      });
    const leerArriba = () => {
      lista.scrollTop = 200;
      fireEvent.scroll(lista);
    };
    const enviar = async () => {
      fireEvent.change(within(region).getByRole('textbox', { name: 'Mensaje' }), { target: { value: 'Hola' } });
      fireEvent.click(within(region).getByRole('button', { name: 'Enviar mensaje' }));
      await within(region).findByText('Hola');
    };
    return { fuente, lista, llegan, leerArriba, enviar, region };
  }

  it('también después de llegar a 50', async () => {
    const { lista, llegan } = await chat();
    await llegan(60);
    lista.scrollTop = 900;
    fireEvent.scroll(lista);
    lista.scrollTop = 880;
    await llegan(1);
    expect(lista.children).toHaveLength(50);
    expect(lista.scrollTop).toBe(1000);
  });

  it('no arrastra a quien subió a leer, y sí muestra el mensaje propio', async () => {
    const { lista, llegan, leerArriba, enviar } = await chat();
    await llegan(60);
    leerArriba();
    await llegan(2);
    expect(lista.scrollTop).toBe(200);
    await enviar();
    await waitFor(() => expect(lista.scrollTop).toBe(1000));
  });

  it('un mensaje oculto no arrastra a quien lee ni frena a quien sigue', async () => {
    const { fuente, lista, llegan, leerArriba } = await chat();
    await llegan(60);
    leerArriba();
    const mensajes = await fuente.mensajes(MOCK_LIVE_CASA);
    await act(async () => fuente.simular.ocultarMensaje(MOCK_LIVE_CASA, mensajes.at(-1)!.id));
    expect(lista.scrollTop).toBe(200);
    lista.scrollTop = 900;
    fireEvent.scroll(lista);
    lista.scrollTop = 880;
    await llegan(1);
    expect(lista.scrollTop).toBe(1000);
  });
});

describe('sesión perdida', () => {
  async function conReserva() {
    const salidas = vi.fn();
    const m = montar((f) => {
      const original = f.suscribirReservas.bind(f);
      vi.spyOn(f, 'suscribirReservas').mockImplementation((fn) => {
        const salir = original(fn);
        return () => (salidas(), salir());
      });
    });
    await comprarSillon();
    await dialogoPago();
    return { ...m, salidas };
  }

  it('al volver a la pestaña desaparecen los datos privados y pide ingresar', async () => {
    const { fuente, salidas } = await conReserva();
    const leer = vi.spyOn(fuente, 'reservas').mockRejectedValue(new SesionPerdida());
    await volver();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const region = await valeria();
    expect(within(region).queryByRole('button', { name: /^Pagar/ })).toBeNull();
    expect(within(region).queryByText('Reservado para vos')).toBeNull();
    expect(screen.getByRole('link', { name: 'Ingresá de nuevo' }).getAttribute('href')).toContain('/auth?redirect=');
    expect(within(region).getByRole('link', { name: 'Ingresá para escribir' })).toBeTruthy();
    expect(salidas).toHaveBeenCalled();
    leer.mockClear();
    await volver();
    expect(leer).not.toHaveBeenCalled();
  });

  it('también por la relectura periódica', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { fuente } = await conReserva();
    vi.spyOn(fuente, 'reservas').mockRejectedValue(new SesionPerdida());
    await act(async () => void (await vi.advanceTimersByTimeAsync(15_000)));
    await screen.findByRole('link', { name: 'Ingresá de nuevo' });
  });

  it('sin reservas abiertas también se entera al volver', async () => {
    const { fuente } = montar();
    await valeria();
    vi.spyOn(fuente, 'reservas').mockRejectedValue(new SesionPerdida());
    await volver();
    await screen.findByRole('link', { name: 'Ingresá de nuevo' });
  });

  it('una falla de red conserva la reserva', async () => {
    const { fuente } = await conReserva();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(fuente, 'reservas').mockRejectedValue(new Error('Failed to fetch'));
    await volver();
    expect(screen.getByRole('dialog', { name: '¡Es tuyo! Pagalo ahora' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Ingresá de nuevo' })).toBeNull();
  });
});

describe('varios pagos pendientes', () => {
  it('los resume en un botón que abre la lista, con el más urgente primero', async () => {
    const { tiempo } = montar();
    await comprarSillon();
    cancelar(await dialogoPago());
    tiempo.t += 60_000;
    fireEvent.click(within(await valeria()).getByRole('button', { name: 'Productos' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Productos de Valeria' })).getByRole('button', { name: 'Comprar Lámpara de mesa' }));
    cancelar(await dialogoPago());
    const resumen = within(await valeria()).getByRole('button', { name: '2 pagos pendientes, el próximo vence en 14:00' });
    resumen.focus();
    fireEvent.click(resumen);
    const lista = await screen.findByRole('dialog', { name: 'Pagos pendientes' });
    const filas = within(lista).getAllByRole('listitem');
    expect(filas.map((f) => within(f).getByRole('heading').textContent)).toEqual(['Sillón tapizado azul', 'Lámpara de mesa']);
    expect(filas[0]!.textContent).toContain('Vence primero · 14:00');
    expect(filas[1]!.textContent).toContain('15:00');
    fireEvent.click(within(filas[1]!).getByRole('button', { name: /^Pagar Lámpara/ }));
    const pago = await dialogoPago();
    expect(pago.textContent).toContain('Lámpara de mesa');
    expect(screen.queryByRole('dialog', { name: 'Pagos pendientes' })).toBeNull();
    cancelar(pago);
    expect(document.activeElement!.textContent).toContain('2 pagos pendientes');
  });
});

describe('pantalla sin lives', () => {
  it.each(['confirmación', 'cancelación'])('con la hoja de pago abierta, la %s deja el foco en Actualizar', async (caso) => {
    const { fuente } = montar((f) => void vi.spyOn(f, 'listar').mockResolvedValue([]));
    await fuente.reservar('sillon', 650);
    const pagar = await screen.findByRole('button', { name: /Pagar Sillón/ });
    pagar.focus();
    fireEvent.click(pagar);
    await dialogoPago();
    await act(async () => {
      if (caso === 'confirmación') fuente.simular.confirmarPago('sillon');
      else await fuente.liberar((await fuente.reservas())[0]!.id);
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Actualizar' }));
  });
});

describe('un live que empieza con la pantalla ya abierta', () => {
  const regiones = () => screen.queryAllByRole('region', { name: /^Live de/ });

  it('aparece solo, sin recargar, cuando no había nada para ver', async () => {
    let empezo = false;
    let avisar = () => {};
    montar((f) => {
      const listar = f.listar.bind(f);
      const alAire = f.alAire.bind(f);
      vi.spyOn(f, 'listar').mockImplementation(async (id) => (empezo ? listar(id) : []));
      vi.spyOn(f, 'alAire').mockImplementation(async () => (empezo ? alAire() : []));
      vi.spyOn(f, 'suscribirAlAire').mockImplementation((fn) => { avisar = fn; return () => {}; });
    });
    expect(await screen.findByText('No hay lives ahora')).toBeTruthy();
    empezo = true;
    await act(async () => avisar());
    expect(await valeria()).toBeTruthy();
  });

  it('mirando otro se suma al final, sin moverlo ni pedir la lista entera de más', async () => {
    let empezo = false;
    const { fuente } = montar((f) => {
      const listar = f.listar.bind(f);
      const alAire = f.alAire.bind(f);
      vi.spyOn(f, 'listar').mockImplementation(async (id) => { const todos = await listar(id); return empezo ? todos.reverse() : todos.slice(0, 1); });
      vi.spyOn(f, 'alAire').mockImplementation(async () => { const todos = await alAire(); return empezo ? todos : todos.slice(0, 1); });
    });
    await waitFor(() => expect(regiones()).toHaveLength(1));
    const primero = regiones()[0].getAttribute('aria-label');
    const volverAVer = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    const listadas = vi.mocked(fuente.listar).mock.calls.length;
    await volverAVer();
    expect(fuente.listar).toHaveBeenCalledTimes(listadas);
    empezo = true;
    await volverAVer();
    await waitFor(() => expect(regiones().length).toBeGreaterThan(1));
    expect(regiones()[0].getAttribute('aria-label')).toBe(primero);
  });
});

describe('la subasta del producto se cierra durante el live', () => {
  it('la tarjeta queda no disponible sin tocarla', async () => {
    let cerrada = false;
    const { tiempo } = montar((f, t) => {
      const cierra = new Date(t.t + 10_000).toISOString();
      const marcar = <T extends Awaited<ReturnType<Fuente['obtener']>>>(live: T) => {
        const item = live?.productos.find((p) => p.id === 'sillon');
        if (item) Object.assign(item, cerrada ? { noDisponible: true, subastaCierraEn: null } : { subastaCierraEn: cierra });
        return live;
      };
      const listar = f.listar.bind(f);
      const obtener = f.obtener.bind(f);
      vi.spyOn(f, 'listar').mockImplementation(async () => (await listar()).map((l) => marcar(l)));
      vi.spyOn(f, 'obtener').mockImplementation(async (id) => marcar(await obtener(id)));
    });
    const region = await valeria();
    const boton = () => within(region).getByRole('button', { name: /Sillón tapizado azul/ }) as HTMLButtonElement;
    expect(boton().disabled).toBe(false);
    cerrada = true;
    tiempo.t += 11_000;
    await waitFor(() => expect(boton().getAttribute('aria-label')).toBe('No disponible: Sillón tapizado azul'), { timeout: 2000 });
    expect(boton().disabled).toBe(true);
    expect(within(region).getByText('La subasta ya terminó')).toBeTruthy();
    expect(within(region).queryByText(/En subasta/)).toBeNull();
  });
});
