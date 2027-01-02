import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PuntoEntrega } from '@/lib/envios/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearFuenteMock } from '@/lib/lives/feed/fuente-mock';
import type { CrearReproductor, OpcionesReproductor } from '@/lib/lives/feed/reproductor';
import type { EventosLive, Respuesta } from '@/lib/lives/feed/types';
import { MOCK_LIVE_CASA, MOCK_LIVE_MUSICA, MOCK_LIVE_ZAPAS } from '@/lib/mocks/lives';
import { LivesFeed } from './lives-feed';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function memoria() {
  const datos = new Map<string, string>();
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
}

type Fuente = ReturnType<typeof crearFuenteMock>;

function montar({
  userId = 'yo' as string | null,
  primeroId = undefined as string | undefined,
  almacen = memoria(),
  preparar = (() => {}) as (fuente: Fuente) => void,
} = {}) {
  const tiempo = { t: 1_000_000 };
  const reloj = { ahora: () => tiempo.t, ajustar: () => {} };
  const fuente = crearFuenteMock({ almacen, ahora: () => tiempo.t, confirmarEnMs: 60_000 });
  const jugadores: (OpcionesReproductor & { vivo: boolean; silenciar: ReturnType<typeof vi.fn> })[] = [];
  const crearReproductor: CrearReproductor = (o) => {
    const jugador = { ...o, vivo: true, silenciar: vi.fn() };
    jugadores.push(jugador);
    o.alCambiar('reproduciendo');
    return { silenciar: jugador.silenciar, destruir: () => void (jugador.vivo = false) };
  };
  preparar(fuente);
  const vista = render(
    <LivesFeed
      userId={userId}
      primeroId={primeroId}
      ahoraServidor={tiempo.t}
      fuente={fuente}
      reloj={reloj}
      crearReproductor={crearReproductor}
      sincronizarReloj={async () => {}}
    />,
  );
  const vivos = () => jugadores.filter((j) => j.vivo);
  return { ...vista, fuente, tiempo, jugadores, vivos, almacen };
}

const live = (nombre: string) => screen.findByRole('region', { name: `Live de ${nombre}` });
const valeria = () => live('Valeria Rojas');
// jsdom no aplica `inert`: hay que buscar dentro del live visible.
const visible = () => within(document.querySelector<HTMLElement>('section[aria-label]:not([inert])')!);
const comprarSillon = async () =>
  fireEvent.click(within(await valeria()).getByRole('button', { name: 'Comprar Sillón tapizado azul' }));
const dialogoPago = () => screen.findByRole('dialog', { name: '¡Es tuyo! Pagalo ahora' });

describe('feed de lives', () => {
  it('muestra la carga y después abre primero el live pedido, con un solo video', async () => {
    const { vivos } = montar({ primeroId: MOCK_LIVE_ZAPAS });
    expect(screen.getByRole('status').textContent).toContain('Cargando lives');
    await live('Lucía Méndez');
    expect(screen.getAllByRole('region')[0]!.getAttribute('aria-label')).toBe('Live de Lucía Méndez');
    await waitFor(() => expect(vivos().map((j) => j.url)).toEqual([`https://mock.playback.invalid/${MOCK_LIVE_ZAPAS}.m3u8`]));
  });

  it('cambia de live con los botones, liberando video y suscripción', async () => {
    const { fuente, vivos } = montar();
    const salidas: string[] = [];
    const original = fuente.suscribirLive.bind(fuente);
    vi.spyOn(fuente, 'suscribirLive').mockImplementation((id, eventos) => {
      const salir = original(id, eventos);
      return () => (salidas.push(id), salir());
    });
    await valeria();
    fireEvent.click(visible().getByRole('button', { name: 'Live siguiente' }));
    await waitFor(() => expect(vivos().map((j) => j.url)).toEqual([`https://mock.playback.invalid/${MOCK_LIVE_MUSICA}.m3u8`]));
    fireEvent.click(visible().getByRole('button', { name: 'Live siguiente' }));
    await waitFor(() => expect(vivos()[0]!.url).toContain(MOCK_LIVE_ZAPAS));
    expect(salidas).toContain(MOCK_LIVE_MUSICA);
    fireEvent.click(visible().getByRole('button', { name: 'Live anterior' }));
    await waitFor(() => expect(vivos()[0]!.url).toContain(MOCK_LIVE_MUSICA));
    expect(vivos()).toHaveLength(1);
  });

  it('deja el foco en el feed para que las flechas lo desplacen', async () => {
    montar();
    await valeria();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Lives\./)));
  });

  it('sigue el scroll del gesto, la rueda o las flechas', async () => {
    const { vivos } = montar();
    await valeria();
    const feed = screen.getByLabelText(/^Lives\./);
    Object.defineProperty(feed, 'clientHeight', { value: 800 });
    feed.scrollTop = 1600;
    fireEvent.scroll(feed);
    await waitFor(() => expect(vivos()[0]!.url).toContain(MOCK_LIVE_ZAPAS));
  });

  it('arranca silenciado y activa el sonido', async () => {
    const { jugadores } = montar();
    await valeria();
    await waitFor(() => expect(jugadores).toHaveLength(1));
    expect(jugadores[0]!.silenciado).toBe(true);
    fireEvent.click(visible().getByRole('button', { name: 'Activar sonido' }));
    expect(jugadores[0]!.silenciar).toHaveBeenLastCalledWith(false);
    expect(visible().getByRole('button', { name: 'Silenciar' })).toBeTruthy();
  });

  it('si el video falla ofrece reintentar', async () => {
    const { jugadores, vivos } = montar();
    await valeria();
    await waitFor(() => expect(jugadores).toHaveLength(1));
    act(() => jugadores[0]!.alCambiar('error'));
    expect(screen.getByText('No pudimos cargar el video.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar video' }));
    await waitFor(() => expect(jugadores).toHaveLength(2));
    expect(vivos()).toHaveLength(1);
  });

  it('quien compra manda el precio que vio, ve la cuenta y puede avisar el pago, sin QR', async () => {
    const { fuente, tiempo } = montar();
    const reservar = vi.spyOn(fuente, 'reservar');
    await comprarSillon();
    const dialogo = await dialogoPago();
    expect(reservar).toHaveBeenCalledWith('sillon', 650);
    expect(dialogo.textContent).toContain('15:00');
    expect(dialogo.textContent).toContain('Bs 650');
    expect(dialogo.textContent).toContain('El pago se arregla con quien vende');
    expect(dialogo.textContent).not.toContain('QR');
    tiempo.t += 61_000;
    await waitFor(() => expect(dialogo.textContent).toContain('13:59'));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Ya pagué' }));
    await within(dialogo).findByRole('button', { name: 'Aviso enviado' });
    expect(within(dialogo).queryByRole('button', { name: 'Ya no lo quiero' })).toBeNull();
    act(() => fuente.simular.confirmarPago('sillon'));
    expect(await screen.findByRole('link', { name: /confirmó tu pago de Bs 650\. Elegí cómo recibirlo en Mis pujas\./ })).toHaveAttribute('href', '/mis-ordenes');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('soltar pide confirmación y avisa que no se puede volver a reservar', async () => {
    const { fuente } = montar();
    const liberar = vi.spyOn(fuente, 'liberar');
    await comprarSillon();
    const dialogo = await dialogoPago();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Ya no lo quiero' }));
    expect(dialogo.textContent).toContain('Para volver a comprarlo en este live, vas a necesitar que quien vende te lo permita.');
    expect(liberar).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Seguir con mi reserva' }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Ya no lo quiero' }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, soltarlo' }));
    const boton = await within(await valeria()).findByRole('button', { name: 'No disponible: Sillón tapizado azul' });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    expect(liberar).toHaveBeenCalledTimes(1);

    const reservas = fuente.reservas;
    vi.spyOn(fuente, 'reservas').mockImplementation(async () => (await reservas()).map((r) => ({ ...r, puedeVolver: true })));
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(await screen.findByText('Ya podés volver a comprar Sillón tapizado azul.')).toBeTruthy();
    expect(within(await valeria()).queryByRole('button', { name: 'No disponible: Sillón tapizado azul' })).toBeNull();
  });

  it('PRECIO_CAMBIO muestra el precio nuevo y no reserva', async () => {
    const { fuente } = montar();
    await valeria();
    vi.spyOn(fuente, 'reservar').mockImplementationOnce(async () => {
      fuente.simular.cambiarPrecio('sillon', 700);
      return { ok: false, codigo: 'PRECIO_CAMBIO', error: 'El precio cambió. Revisá el nuevo precio.', precio: 700 };
    });
    await comprarSillon();
    await screen.findByText('El precio cambió. Revisá el nuevo precio.');
    expect((await valeria()).textContent).toContain('Bs 700');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('SUBASTA_TERMINADA deja el producto como no disponible', async () => {
    const { fuente } = montar();
    await valeria();
    act(() => fuente.simular.terminarSubasta('sillon'));
    await comprarSillon();
    await screen.findByText('La subasta de este producto ya terminó.');
    fireEvent.click(visible().getByRole('button', { name: 'Live siguiente' }));
    fireEvent.click(visible().getByRole('button', { name: 'Live anterior' }));
    const boton = within(await valeria()).getByRole('button', { name: 'No disponible: Sillón tapizado azul' });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
  });

  it('un doble toque reserva una vez y un fallo de red no deja el botón trabado', async () => {
    const { fuente } = montar();
    await valeria();
    let fallar!: (e: Error) => void;
    const reservar = vi.spyOn(fuente, 'reservar').mockImplementationOnce(() => new Promise<Respuesta>((_, no) => (fallar = no)));
    await comprarSillon();
    const ocupado = await within(await valeria()).findByRole('button', { name: 'Reservando… Sillón tapizado azul' });
    fireEvent.click(ocupado);
    expect(reservar).toHaveBeenCalledTimes(1);
    act(() => fallar(new Error('red')));
    await screen.findByText(/No pudimos confirmar la compra/);
    const libre = within(await valeria()).getByRole('button', { name: 'Comprar Sillón tapizado azul' });
    expect((libre as HTMLButtonElement).disabled).toBe(false);
  });

  it('lo reservado por otra persona se ve reservado con su plazo', async () => {
    montar({ primeroId: MOCK_LIVE_MUSICA });
    const diego = await live('Diego Suárez');
    expect(diego.textContent).toContain('Andrea S. lo está pagando: 12:40');
    expect((within(diego).getByRole('button', { name: 'Reservado: Guitarra criolla con funda' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('la reserva sobrevive a la recarga, al cambio de live y al fin del live', async () => {
    const primera = montar();
    await comprarSillon();
    await dialogoPago();
    act(() => primera.fuente.simular.finalizar(MOCK_LIVE_CASA));
    await screen.findByText('El live terminó');
    cleanup();

    montar({ almacen: primera.almacen, primeroId: MOCK_LIVE_ZAPAS });
    const boton = await within(await live('Lucía Méndez')).findByRole('button', { name: 'Pagar Sillón tapizado azul · 15:00' });
    fireEvent.click(boton);
    await dialogoPago();
  });

  it('al vencer el plazo pide vencer las reservas y refresca', async () => {
    const { fuente, tiempo } = montar();
    const vencer = vi.spyOn(fuente, 'vencer');
    await comprarSillon();
    await dialogoPago();
    tiempo.t += 900_001;
    const aviso = await screen.findByRole('button', { name: /^Se venció tu plazo para pagar Sillón tapizado azul\./ }, { timeout: 3000 });
    expect(vencer).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(aviso);
    expect(screen.getByRole('dialog')).toHaveTextContent('Sillón tapizado azul');
    expect(screen.queryByText(/^Se venció tu plazo/)).toBeNull();
  });

  it('agrupa catálogo, sin ofrecer comprar lo próximo; comprar lo anterior no mueve el vivo', async () => {
    const { fuente } = montar();
    const region = within(await valeria());
    const reservar = vi.spyOn(fuente, 'reservar');
    fireEvent.click(region.getByRole('button', { name: 'Productos' }));
    const hoja = within(await screen.findByRole('dialog', { name: 'Productos de Valeria' }));
    expect(hoja.getByRole('region', { name: 'Ahora' }).textContent).toContain('Sillón tapizado azul');
    const proximos = within(hoja.getByRole('region', { name: 'Próximamente' }));
    expect(proximos.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('Mesa de comedor'), expect.stringContaining('Guitarra criolla'),
    ]);
    expect(proximos.getByText('Bs 900')).toBeTruthy();
    expect(proximos.queryByRole('button', { name: /Comprar/ })).toBeNull();
    expect(proximos.queryByRole('link')).toBeNull();
    const pasados = within(hoja.getByRole('region', { name: 'Ya salieron' }));
    fireEvent.click(pasados.getByRole('button', { name: 'Comprar Lámpara de mesa' }));
    expect((await dialogoPago()).textContent).toContain('Lámpara de mesa');
    expect(reservar).toHaveBeenCalledExactlyOnceWith('lampara', 120);
    expect(region.getByRole('button', { name: 'Comprar Sillón tapizado azul' })).toBeTruthy();
  });

  it('el toque del producto saliente mantiene su id y precio aunque cambie lo mostrado', async () => {
    const { fuente } = montar();
    const region = within(await valeria());
    const reservar = vi.spyOn(fuente, 'reservar');
    fireEvent.click(region.getByRole('button', { name: 'Comprar Sillón tapizado azul' }));
    act(() => fuente.simular.mostrarProducto('mesa'));
    expect(region.getByRole('button', { name: 'Comprar Mesa de comedor' })).toBeTruthy();
    const pago = await dialogoPago();
    expect(reservar).toHaveBeenCalledExactlyOnceWith('sillon', 650);
    expect(pago.textContent).toContain('Bs 650');
    expect(pago.textContent).toContain('Sillón tapizado azul');
    cancelar(pago);
    const reabrir = region.getByRole('button', { name: /Pagar Sillón tapizado azul/ });
    expect(document.activeElement).toBe(reabrir);
    fireEvent.click(reabrir);
    expect((await dialogoPago()).textContent).toContain('Bs 650');
  });

  it('la tira ignora toques en el producto entrante por 700 ms sin deshabilitar el botón', async () => {
    let instante = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => instante);
    const { fuente } = montar();
    const region = within(await valeria());
    const reservar = vi.spyOn(fuente, 'reservar');
    const anterior = region.getByRole('button', { name: 'Comprar Sillón tapizado azul' });
    act(() => fuente.simular.mostrarProducto('mesa'));
    const comprar = region.getByRole('button', { name: 'Comprar Mesa de comedor' });
    expect(anterior.isConnected).toBe(false);
    expect(comprar).toBeEnabled();
    expect(comprar.hasAttribute('aria-disabled')).toBe(false);
    await act(async () => { fireEvent.click(comprar); });
    expect(reservar).not.toHaveBeenCalled();
    instante += 699;
    await act(async () => { fireEvent.click(comprar); });
    expect(reservar).not.toHaveBeenCalled();
    expect(await fuente.reservas()).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();

    instante += 1;
    fireEvent.click(comprar);
    expect((await dialogoPago()).textContent).toContain('Mesa de comedor');
    expect(reservar).toHaveBeenCalledExactlyOnceWith('mesa', 900);
  });

  it('un cambio de precio sin cambiar el producto no bloquea el toque ni envía el precio anterior', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    const { fuente } = montar();
    const region = within(await valeria());
    const reservar = vi.spyOn(fuente, 'reservar');
    act(() => fuente.simular.cambiarPrecio('sillon', 700));
    expect(region.getByText('Bs 700')).toBeTruthy();
    fireEvent.click(region.getByRole('button', { name: 'Comprar Sillón tapizado azul' }));
    expect((await dialogoPago()).textContent).toContain('Bs 700');
    expect(reservar).toHaveBeenCalledExactlyOnceWith('sillon', 700);
  });

  it('quita la acción del producto aún sin salida aunque ya apunte a él el live, también para anónimos', async () => {
    const { fuente } = montar({ userId: null, preparar: (f) => {
      const listar = f.listar.bind(f);
      const obtener = f.obtener.bind(f);
      const apuntar = <T extends Awaited<ReturnType<Fuente['obtener']>>>(live: T) =>
        live?.id === MOCK_LIVE_CASA ? { ...live, productoMostradoId: 'mesa' } : live;
      vi.spyOn(f, 'listar').mockImplementation(async (id) => (await listar(id)).map(apuntar));
      vi.spyOn(f, 'obtener').mockImplementation(async (id) => apuntar(await obtener(id)));
    } });
    const region = within(await valeria());
    expect(region.getByRole('region', { name: 'Ahora en pantalla' }).textContent).toContain('Mesa de comedor');
    expect(region.queryByRole('link', { name: /Comprar/ })).toBeNull();
    fireEvent.click(region.getByRole('button', { name: 'Productos' }));
    const hoja = within(await screen.findByRole('dialog', { name: 'Productos de Valeria' }));
    expect(within(hoja.getByRole('region', { name: 'Ahora' })).queryByRole('link', { name: /Comprar/ })).toBeNull();
    expect(await fuente.reservas()).toEqual([]);
  });

  it('el catálogo reserva con un toque aun durante la espera de la tira', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    const { fuente } = montar();
    const region = within(await valeria());
    const reservar = vi.spyOn(fuente, 'reservar');
    act(() => fuente.simular.mostrarProducto('mesa'));
    fireEvent.click(region.getByRole('button', { name: 'Productos' }));
    const hoja = within(await screen.findByRole('dialog', { name: 'Productos de Valeria' }));
    const ahora = within(hoja.getByRole('region', { name: 'Ahora' }));
    fireEvent.click(ahora.getByRole('button', { name: 'Comprar Mesa de comedor' }));
    expect((await dialogoPago()).textContent).toContain('Mesa de comedor');
    expect(reservar).toHaveBeenCalledExactlyOnceWith('mesa', 900);
    expect(screen.queryByRole('dialog', { name: 'Productos de Valeria' })).toBeNull();
  });

  it('reagrupa cambios de orden y salida; una ráfaga del live relee la lista una sola vez y quita productos', async () => {
    let eventos!: EventosLive;
    const { fuente } = montar({ preparar: (f) => {
      const suscribir = f.suscribirLive.bind(f);
      vi.spyOn(f, 'suscribirLive').mockImplementation((id, e) => {
        eventos = e;
        return suscribir(id, e);
      });
    } });
    fireEvent.click(within(await valeria()).getByRole('button', { name: 'Productos' }));
    const hoja = within(await screen.findByRole('dialog', { name: 'Productos de Valeria' }));
    const titulos = () => within(hoja.getByRole('region', { name: 'Próximamente' })).getAllByRole('listitem').map((f) => f.textContent);
    const live = (await fuente.obtener(MOCK_LIVE_CASA))!;
    const mesa = live.productos.find((p) => p.id === 'mesa')!;
    const guitarra = live.productos.find((p) => p.id === 'guitarra-casa')!;
    act(() => eventos.onProducto({ ...guitarra, orden: 0, salioEn: null }));
    expect(titulos()).toEqual([expect.stringContaining('Guitarra criolla'), expect.stringContaining('Mesa de comedor')]);
    act(() => eventos.onProducto({ ...mesa, salioEn: '2026-12-27T10:00:00Z' }));
    expect(within(hoja.getByRole('region', { name: 'Ya salieron' })).getByRole('button', { name: 'Comprar Mesa de comedor' })).toBeTruthy();
    const leer = vi.spyOn(fuente, 'obtener').mockResolvedValue({ ...live, productos: live.productos.filter((p) => p.id !== 'guitarra-casa') });
    act(() => {
      eventos.onLive(live);
      eventos.onLive(live);
      eventos.onLive(live);
    });
    await waitFor(() => expect(hoja.queryByText('Guitarra criolla')).toBeNull());
    expect(leer).toHaveBeenCalledExactlyOnceWith(MOCK_LIVE_CASA);
  });

  it.each([
    ['PRODUCTO_PROXIMAMENTE', 'Este producto todavía no salió. Esperá a que aparezca en el live.'],
    ['PRODUCTO_QUITADO', 'Este producto ya no está en el live.'],
  ])('muestra %s y refresca sin crear una reserva', async (codigo, error) => {
    const { fuente } = montar();
    await valeria();
    const live = (await fuente.obtener(MOCK_LIVE_CASA))!;
    vi.spyOn(fuente, 'reservar').mockImplementationOnce(async () => {
      vi.spyOn(fuente, 'obtener').mockResolvedValue({
        ...live,
        productoMostradoId: null,
        productos: codigo === 'PRODUCTO_QUITADO' ? live.productos.filter((p) => p.id !== 'sillon')
          : live.productos.map((p) => p.id === 'sillon' ? { ...p, salioEn: null } : p),
      });
      return { ok: false, codigo, error };
    });
    await comprarSillon();
    await screen.findByText(error);
    const region = within(await valeria());
    await waitFor(() => expect(region.queryByRole('button', { name: /Comprar Sillón/ })).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await fuente.reservas()).toEqual([]);
  });
  it('el chat envía, recibe en vivo y quita los mensajes ocultos', async () => {
    const { fuente } = montar();
    const region = await valeria();
    await within(region).findByText('¿Tiene alguna mancha?');
    const campo = within(region).getByRole('textbox', { name: 'Mensaje' });
    fireEvent.change(campo, { target: { value: 'Hola' } });
    fireEvent.click(within(region).getByRole('button', { name: 'Enviar mensaje' }));
    await within(region).findByText('Hola');
    expect((campo as HTMLInputElement).value).toBe('');
    act(() => fuente.simular.recibirMensaje(MOCK_LIVE_CASA, 'Nuevo aviso', 'Ana P.'));
    await within(region).findByText('Nuevo aviso');
    act(() => fuente.simular.ocultarMensaje(MOCK_LIVE_CASA, `${MOCK_LIVE_CASA}-m0`));
    await waitFor(() => expect(within(region).queryByText('¿Tiene alguna mancha?')).toBeNull());
  });

  it('si el envío falla conserva el texto y muestra el error', async () => {
    const { fuente } = montar();
    const region = await valeria();
    vi.spyOn(fuente, 'enviarMensaje').mockResolvedValueOnce({ ok: false, codigo: 'LIMITE_MENSAJES', error: 'Estás escribiendo muy rápido. Esperá unos segundos.' });
    const campo = within(region).getByRole('textbox', { name: 'Mensaje' });
    fireEvent.change(campo, { target: { value: 'Hola' } });
    fireEvent.click(within(region).getByRole('button', { name: 'Enviar mensaje' }));
    await screen.findByText('Estás escribiendo muy rápido. Esperá unos segundos.');
    expect((campo as HTMLInputElement).value).toBe('Hola');
  });

  it('sin sesión se puede leer, y comprar o escribir llevan a ingresar y volver', async () => {
    montar({ userId: null });
    const region = await valeria();
    await within(region).findByText('¿Tiene alguna mancha?');
    const destino = `/auth?redirect=%2Flives%2F${MOCK_LIVE_CASA}`;
    expect(within(region).getByRole('link', { name: 'Ingresá para escribir' }).getAttribute('href')).toBe(destino);
    expect(within(region).getByRole('link', { name: 'Comprar Sillón tapizado azul' }).getAttribute('href')).toBe(destino);
    expect(within(region).queryByRole('textbox')).toBeNull();
  });

  it('tiene estado vacío y de error con reintento', async () => {
    const fuente = crearFuenteMock({ almacen: memoria() });
    const listar = vi.spyOn(fuente, 'listar').mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce([]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<LivesFeed userId={null} ahoraServidor={0} fuente={fuente} sincronizarReloj={async () => {}} />);
    await screen.findByText('No pudimos cargar los lives.');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('No hay lives ahora');
    expect(listar).toHaveBeenCalledTimes(2);
    // Sin lives no se tapa el menú de Remata.
    expect(document.querySelector('[data-lives-feed]')).toBeNull();
  });

  it('desde un live se puede volver a Remata', async () => {
    montar();
    const region = within(await valeria());
    expect(region.getByRole('link', { name: 'Volver a Remata' }).getAttribute('href')).toBe('/');
    expect(document.querySelector('[data-lives-feed]')).not.toBeNull();
  });
});

const sinRealtime = (f: Fuente) => void vi.spyOn(f, 'suscribirReservas').mockReturnValue(() => {});
const confirmado = () => screen.findByText(/confirmó tu pago de Bs 650/);
const cancelar = (dialogo: HTMLElement) => fireEvent(dialogo, new Event('cancel', { cancelable: true }));
/** En el navegador el botón pierde el foco al deshabilitarse; jsdom no lo hace solo. */
function tocar(boton: HTMLElement) {
  boton.focus();
  fireEvent.click(boton);
  const b = boton as HTMLButtonElement;
  const apagado = b.disabled;
  b.disabled = false;
  b.blur();
  b.disabled = apagado;
}

/** Deja retenida la próxima lectura de reservas, con los datos de ese momento. */
function retenedor(f: Fuente) {
  const leer = f.reservas.bind(f);
  const sueltas: (() => void)[] = [];
  let pendientes = 0;
  vi.spyOn(f, 'reservas').mockImplementation(async () => {
    const foto = await leer();
    if (pendientes > 0) {
      pendientes -= 1;
      await new Promise<void>((ok) => sueltas.push(ok));
    }
    return foto;
  });
  return { retener: (n = 1) => void (pendientes = n), soltar: (i: number) => act(async () => sueltas[i]!()), sueltas };
}

describe('reserva abierta sin Realtime', () => {
  it('la relee cada 15 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { fuente } = montar({ preparar: sinRealtime });
    await comprarSillon();
    await dialogoPago();
    act(() => fuente.simular.confirmarPago('sillon'));
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    await confirmado();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Pagar/ })).toBeNull();
  });

  it('la relee al volver a la pestaña', async () => {
    const { fuente } = montar({ preparar: sinRealtime });
    await comprarSillon();
    await dialogoPago();
    act(() => fuente.simular.confirmarPago('sillon'));
    fireEvent.focus(window);
    await confirmado();
  });

  it('la relee al abrir la hoja de pago', async () => {
    const { fuente } = montar({ preparar: sinRealtime });
    await comprarSillon();
    cancelar(await dialogoPago());
    act(() => fuente.simular.confirmarPago('sillon'));
    fireEvent.click(within(await valeria()).getByRole('button', { name: /^Pagar Sillón/ }));
    await confirmado();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('respuestas cruzadas', () => {
  it('un chat activo no descarta los datos del producto', async () => {
    const { fuente } = montar();
    await valeria();
    const obtener = fuente.obtener.bind(fuente);
    let n = 0;
    vi.spyOn(fuente, 'obtener').mockImplementation(async (id) => {
      const live = await obtener(id);
      fuente.simular.recibirMensaje(id, `ruido ${(n += 1)}`, 'Ana P.');
      live!.productos[0]!.estado = 'vendido';
      return live;
    });
    fireEvent(window, new Event('online'));
    await within(await valeria()).findByRole('button', { name: 'Vendido: Sillón tapizado azul' });
    await screen.findByText('ruido 1');
  });

  it('una lectura vieja de reservas no devuelve el botón de pagar', async () => {
    let lecturas!: ReturnType<typeof retenedor>;
    let cambio!: () => void;
    const { fuente } = montar({
      preparar: (f) => {
        lecturas = retenedor(f);
        const suscribir = f.suscribirReservas.bind(f);
        vi.spyOn(f, 'suscribirReservas').mockImplementation((fn) => suscribir((cambio = fn)));
      },
    });
    await comprarSillon();
    await dialogoPago();
    lecturas.retener();
    act(() => cambio());
    await waitFor(() => expect(lecturas.sueltas).toHaveLength(1));
    act(() => fuente.simular.confirmarPago('sillon'));
    await confirmado();
    await lecturas.soltar(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Pagar/ })).toBeNull();
  });

  it('una lectura pedida antes de comprar no cierra la hoja de pago', async () => {
    let lecturas!: ReturnType<typeof retenedor>;
    montar({ preparar: (f) => (lecturas = retenedor(f)).retener(20) });
    await comprarSillon();
    await dialogoPago();
    await lecturas.soltar(0);
    expect(screen.queryByRole('dialog')).not.toBeNull();
  });
});

describe('foco en las hojas', () => {
  const dentro = (dialogo: HTMLElement) => {
    expect(dialogo.contains(document.activeElement)).toBe(true);
    expect(document.activeElement!.matches(':disabled')).toBe(false);
  };

  it('queda dentro al volver de la confirmación de soltar', async () => {
    montar();
    await comprarSillon();
    const dialogo = await dialogoPago();
    for (const nombre of ['Ya no lo quiero', 'Seguir con mi reserva']) {
      const boton = within(dialogo).getByRole('button', { name: nombre });
      boton.focus();
      fireEvent.click(boton);
      dentro(dialogo);
    }
  });

  it('queda dentro después de avisar el pago', async () => {
    montar();
    await comprarSillon();
    const dialogo = await dialogoPago();
    const boton = within(dialogo).getByRole('button', { name: 'Ya pagué' });
    boton.focus();
    fireEvent.click(boton);
    await within(dialogo).findByRole('button', { name: 'Aviso enviado' });
    dentro(dialogo);
  });

  it('al cerrar con Escape vuelve al botón con el que se compró', async () => {
    montar();
    const boton = within(await valeria()).getByRole('button', { name: 'Comprar Sillón tapizado azul' });
    tocar(boton);
    cancelar(await dialogoPago());
    expect(document.activeElement).toBe(within(await valeria()).getByRole('button', { name: /^Pagar Sillón/ }));
  });

  it('si ese botón ya no está va a Ver pago', async () => {
    montar();
    fireEvent.click(within(await valeria()).getByRole('button', { name: 'Productos' }));
    const hoja = await screen.findByRole('dialog', { name: 'Productos de Valeria' });
    tocar(within(hoja).getByRole('button', { name: 'Comprar Lámpara de mesa' }));
    cancelar(await dialogoPago());
    expect(document.activeElement).toBe(visible().getByRole('button', { name: /^Pagar Lámpara de mesa/ }));
  });
});

describe('estados y accesibilidad', () => {
  it('en producción sin Supabase muestra un error y ningún dato de muestra', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    render(<LivesFeed userId={null} ahoraServidor={0} sincronizarReloj={async () => {}} />);
    await screen.findByText('Los lives no están disponibles.');
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('fuera de producción sin Supabase usa la muestra', async () => {
    render(<LivesFeed userId={null} ahoraServidor={0} sincronizarReloj={async () => {}} />);
    await valeria();
  });

  it('una cuenta restringida ve que no puede usar lives', async () => {
    montar({
      primeroId: MOCK_LIVE_CASA,
      preparar: (f) => {
        vi.spyOn(f, 'listar').mockResolvedValue([]);
        vi.spyOn(f, 'habilitada').mockResolvedValue(false);
      },
    });
    await screen.findByText('Tu cuenta no puede usar lives');
    expect(screen.queryByText('No hay lives ahora')).toBeNull();
    expect(screen.queryByText('Ese live no está disponible.')).toBeNull();
  });

  it('el chat no anuncia cada mensaje y vacío no recibe el foco', async () => {
    montar({ preparar: (f) => void vi.spyOn(f, 'mensajes').mockResolvedValue([]) });
    const chat = within(await valeria()).getByRole('list', { name: 'Chat' });
    expect(chat.getAttribute('aria-live')).toBeNull();
    expect(chat.tabIndex).toBe(-1);
  });

  it('marca Vos solo lo que envié y vende lo del vendedor', async () => {
    const { fuente } = montar();
    const region = await valeria();
    expect((await within(region).findByText('Vendedor')).parentElement).toHaveTextContent('Valeria R. Vendedor');
    vi.spyOn(fuente, 'enviarMensaje').mockImplementationOnce(async (id, texto) => ({
      ok: true,
      mensajeId: fuente.simular.recibirMensaje(id, texto, 'Marco C.'),
    }));
    fireEvent.change(within(region).getByRole('textbox', { name: 'Mensaje' }), { target: { value: 'Hola' } });
    fireEvent.click(within(region).getByRole('button', { name: 'Enviar mensaje' }));
    await waitFor(() => expect(within(region).getByText('Hola').parentElement!.textContent).toBe('Vos Hola'));
    expect(within(region).queryByText('Marco C.')).toBeNull();
    expect(within(region).getByText('Carla M.')).toBeTruthy();
  });

  it('LIMITE_RESERVAS muestra el mensaje del servidor y el producto sigue a la venta', async () => {
    const { fuente } = montar();
    await valeria();
    vi.spyOn(fuente, 'reservar').mockResolvedValueOnce({ ok: false, codigo: 'LIMITE_RESERVAS', error: 'Ya tenés 3 reservas abiertas.' });
    await comprarSillon();
    await screen.findByText('Ya tenés 3 reservas abiertas.');
    const boton = within(await valeria()).getByRole('button', { name: 'Comprar Sillón tapizado azul' });
    expect((boton as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('entregas en el feed', () => {
  const conEntregas = (entregas: PuntoEntrega[], vendido = false) => (fuente: Fuente) => {
    const original = fuente.listar.bind(fuente);
    vi.spyOn(fuente, 'listar').mockImplementation(async (id) => (await original(id)).map((l) => ({
      ...l, productos: l.productos.map((p) => ({ ...p, entregas, ...(vendido ? { estado: 'vendido' as const } : {}) })),
    })));
  };
  const puntos = [{ dia: 6, desde: 10, hasta: 12, lugar: 'Plaza 24 de Septiembre' }, { dia: 1, desde: 9, hasta: 11, lugar: 'Mercado Los Pozos' }];
  const linea = 'Entrega: sáb 10 a 12 · Plaza 24 de Septiembre y 1 más';

  it('lo dice en una línea en el producto en pantalla y en la lista', async () => {
    montar({ preparar: conEntregas(puntos) });
    await valeria();
    expect(visible().getByText(linea)).toBeTruthy();
    fireEvent.click(visible().getByRole('button', { name: 'Productos' }));
    const lista = await screen.findByRole('dialog');
    expect(within(lista).getAllByText(linea).length).toBeGreaterThan(0);
  });

  it('sin puntos dice que coordinan por WhatsApp', async () => {
    montar({ preparar: conEntregas([]) });
    await valeria();
    expect(visible().getByText('Coordinan la entrega por WhatsApp')).toBeTruthy();
  });

  it('no lo muestra en un producto vendido', async () => {
    montar({ preparar: conEntregas(puntos, true) });
    await valeria();
    expect(screen.queryByText(linea)).toBeNull();
  });
});

describe('silencio en el chat', () => {
  const campo = () => visible().queryByRole('textbox', { name: 'Mensaje' });
  const enviar = (texto: string) => {
    fireEvent.change(campo()!, { target: { value: texto } });
    fireEvent.click(visible().getByRole('button', { name: 'Enviar mensaje' }));
  };
  const silenciado = { ok: false as const, codigo: 'SILENCIADO', error: 'No podés escribir.', hasta: null, motivo: 'Insultos' };

  it('al entrar silenciada reemplaza el campo y deja comprar', async () => {
    montar({ preparar: (f) => { vi.spyOn(f, 'miSilencio').mockResolvedValue({ alcance: 'live', hasta: null, motivo: 'Insultos' }); } });
    await valeria();
    await waitFor(() => expect(visible().getByText('No podés escribir en este live')).toBeTruthy());
    expect(visible().getByText('Motivo: “Insultos”')).toBeTruthy();
    expect(visible().getByText('Podés seguir mirando y comprando.')).toBeTruthy();
    expect(campo()).toBeNull();
    expect(visible().getByRole('button', { name: 'Comprar Sillón tapizado azul' })).toBeTruthy();
  });

  it('si la silencian al enviar, cuando vence vuelve el campo con lo escrito', async () => {
    let hasta = '';
    const { tiempo } = montar({
      preparar: (f) => {
        vi.spyOn(f, 'enviarMensaje').mockImplementation(async () => ({ ...silenciado, hasta }));
      },
    });
    await valeria();
    hasta = new Date(tiempo.t + 100).toISOString();
    enviar('Hola a todos');
    await waitFor(() => expect(visible().getByText(/No podés escribir hasta/)).toBeTruthy());
    expect(campo()).toBeNull();
    await waitFor(() => expect(visible().getByText('Ya podés volver a escribir.')).toBeTruthy());
    expect((campo() as HTMLInputElement).value).toBe('Hola a todos');
  });

  it('al volver a la página se entera de que lo levantaron', async () => {
    let silencio: { alcance: 'live'; hasta: null; motivo: string } | null = { alcance: 'live', hasta: null, motivo: 'Insultos' };
    montar({ preparar: (f) => { vi.spyOn(f, 'miSilencio').mockImplementation(async () => silencio); } });
    await valeria();
    await waitFor(() => expect(campo()).toBeNull());
    silencio = null;
    fireEvent.focus(window);
    await waitFor(() => expect(visible().getByText('Ya podés volver a escribir.')).toBeTruthy());
    expect(campo()).toBeTruthy();
  });

  it('si no se puede consultar, el chat sigue disponible', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    montar({ preparar: (f) => { vi.spyOn(f, 'miSilencio').mockRejectedValue(new Error('red')); } });
    await valeria();
    expect(campo()).toBeTruthy();
    expect(visible().queryByText(/No podés escribir/)).toBeNull();
  });
});
