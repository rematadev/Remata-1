import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Estudio } from './estudio';
import type { CrearEmisor } from '@/lib/lives/estudio/emisor';
import { crearFuenteEstudioMock } from '@/lib/lives/estudio/fuente-mock';
import type { FuenteEstudio, ReservaVencida, ReservaVendedor, Resultado } from '@/lib/lives/estudio/types';

vi.mock('@/lib/lives/actions', () => ({ prepararCanalLive: vi.fn(), finalizarLive: vi.fn() }));
vi.mock('@/lib/lives/carga-rapida/actions', () => ({ crearProductoLive: vi.fn() }));
vi.mock('@/lib/lives/carga-rapida/imagen', () => ({
  prepararArchivo: vi.fn(async () => ({ ok: true, foto: new Blob(['foto'], { type: 'image/jpeg' }) })),
  capturarCuadro: vi.fn(),
}));

type Pista = { kind: string; enabled: boolean; stop: ReturnType<typeof vi.fn>; alTerminar: () => void; addEventListener(e: string, fn: () => void): void; getSettings(): object };
const pistas: Pista[] = [];
class Flujo {
  constructor(readonly t: Pista[]) {}
  getTracks() { return this.t; }
  getVideoTracks() { return this.t.filter((p) => p.kind === 'video'); }
  getAudioTracks() { return this.t.filter((p) => p.kind === 'audio'); }
}
function flujo(pedido?: MediaStreamConstraints) {
  const nuevas = (['video', 'audio'] as const).filter((kind) => !pedido || pedido[kind]).map((kind): Pista => {
    const pista: Pista = {
      kind, enabled: true, stop: vi.fn(), alTerminar: () => {},
      addEventListener: (_e, fn) => void (pista.alTerminar = fn),
      getSettings: () => ({}),
    };
    return pista;
  });
  pistas.push(...nuevas);
  return new Flujo(nuevas);
}
const getUserMedia = vi.fn(async (pedido?: MediaStreamConstraints) => flujo(pedido));

let ordenLlamadas: string[] = [];
const emisor = { iniciar: vi.fn(async () => void ordenLlamadas.push('video')), cambiarMedios: vi.fn(async () => {}), encuadrar: vi.fn(), destruir: vi.fn() };
const crearEmisor: CrearEmisor = () => emisor;

const memoria = () => {
  const datos = new Map<string, string>();
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
};
const nuevaFuente = () => crearFuenteEstudioMock({ almacen: memoria(), demoraMs: 0 });
const montar = (fuente: FuenteEstudio | null) =>
  render(<Estudio userId={null} ahoraServidor={Date.now()} fuente={fuente} crearEmisor={crearEmisor} />);

async function abrirLive(fuente: FuenteEstudio, iniciar = true) {
  const creado = await fuente.crearLive('Muebles');
  const liveId = creado.ok ? creado.id! : '';
  const catalogo = await fuente.catalogo();
  await fuente.agregarProducto(liveId, catalogo[0].id, 650);
  await fuente.agregarProducto(liveId, catalogo[1].id, 120);
  const items = (await fuente.obtener(liveId))!.productos;
  await fuente.mostrar(liveId, items[0].id);
  if (iniciar) await fuente.iniciar(liveId);
  return { liveId, items };
}

const reserva = (cambios: Partial<ReservaVendedor> = {}): ReservaVendedor => ({
  id: 'r1', liveId: 'live-1', liveProductoId: 'lp', precio: 650, moneda: 'BOB',
  venceEn: new Date(Date.now() + 10 * 60_000).toISOString(), pagoReportadoEn: null, enSubasta: true,
  titulo: 'Sillón tapizado azul', foto: null, compradorNombre: 'Rodrigo G.', ...cambios,
});

async function retomar() {
  const boton = await screen.findByRole('button', { name: 'Retomar transmisión' });
  await waitFor(() => expect(boton).toBeEnabled());
  fireEvent.click(boton);
  await waitFor(() => expect(screen.getByText('En vivo')).toBeInTheDocument());
}

beforeEach(() => {
  pistas.length = 0;
  ordenLlamadas = [];
  vi.clearAllMocks();
  vi.stubGlobal('MediaStream', Flujo);
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia, enumerateDevices: async () => [
      { kind: 'videoinput', deviceId: 'c1', label: 'Frontal' },
      { kind: 'videoinput', deviceId: 'c2', label: 'Trasera' },
      { kind: 'audioinput', deviceId: 'm1', label: 'Micrófono interno' },
    ] },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('preparar', () => {
  it('sale al aire con los productos y precios elegidos, recién con el video conectado', async () => {
    const fuente = nuevaFuente();
    const iniciar = fuente.iniciar;
    fuente.iniciar = vi.fn(async (id: string) => { ordenLlamadas.push('iniciar_live'); return iniciar(id); });
    montar(fuente);
    fireEvent.change(await screen.findByLabelText('Título del live'), { target: { value: 'Living' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Lámpara de mesa/ }));
    fireEvent.change(screen.getByLabelText('Precio en el live de Lámpara de mesa'), { target: { value: '110' } });
    const salir = await screen.findByRole('button', { name: 'Salir en vivo con 1 producto' });
    await waitFor(() => expect(salir).toBeEnabled());
    fireEvent.click(salir);
    await waitFor(() => expect(screen.getByText('En vivo')).toBeInTheDocument());
    expect(ordenLlamadas).toEqual(['video', 'iniciar_live']);
    const live = (await fuente.liveAbierto())!;
    expect(live.titulo).toBe('Living');
    expect(live.productos.map((p) => [p.titulo, p.precio])).toEqual([['Lámpara de mesa', 110]]);
    expect(live.productoMostradoId).toBe(live.productos[0].id);
  });

  it('explica la subasta y no crea el live si el precio no supera la puja', async () => {
    const fuente = nuevaFuente();
    montar(fuente);
    fireEvent.change(await screen.findByLabelText('Título del live'), { target: { value: 'Living' } });
    expect(screen.getAllByText(/la subasta se pausa mientras alguien lo tenga reservado/).length).toBe(2);
    fireEvent.click(screen.getByRole('checkbox', { name: /Sillón tapizado azul/ }));
    fireEvent.change(screen.getByLabelText('Precio en el live de Sillón tapizado azul'), { target: { value: '480' } });
    const salir = screen.getByRole('button', { name: /Salir en vivo/ });
    await waitFor(() => expect(salir).toBeEnabled());
    fireEvent.click(salir);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sillón tapizado azul: el precio tiene que superar la puja más alta (Bs 480).');
    expect(await fuente.liveAbierto()).toBeNull();
  });

  it('retoma el live que quedó preparado en vez de fallar', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente, false);
    const crear = vi.spyOn(fuente, 'crearLive');
    montar(fuente);
    expect(await screen.findByLabelText('Título del live')).toHaveValue('Muebles');
    expect(screen.getByRole('checkbox', { name: /Sillón tapizado azul/ })).toBeChecked();
    const salir = screen.getByRole('button', { name: 'Salir en vivo con 2 productos' });
    await waitFor(() => expect(salir).toBeEnabled());
    fireEvent.click(salir);
    await waitFor(() => expect(screen.getByText('En vivo')).toBeInTheDocument());
    expect(crear).not.toHaveBeenCalled();
  });

  it('explica el permiso denegado y deja reintentar', async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    montar(nuevaFuente());
    expect(await screen.findByText(/No tenemos permiso para usar la cámara/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Salir en vivo/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar cámara' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Salir en vivo/ })).toBeEnabled());
  });

  it('deja elegir cámara y micrófono', async () => {
    montar(nuevaFuente());
    fireEvent.change(await screen.findByLabelText('Cámara'), { target: { value: 'c2' } });
    await waitFor(() => expect(getUserMedia).toHaveBeenLastCalledWith(expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'c2' } }) })));
    expect(pistas[0].stop).toHaveBeenCalled();
    expect(screen.getByLabelText('Micrófono')).toBeInTheDocument();
  });

  it('avisa en un navegador dentro de otra app y no pide la cámara', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14; wv) Instagram');
    montar(nuevaFuente());
    expect(await screen.findByText(/Abrí esta página en Chrome o Safari/)).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('sin fuente de datos muestra un error, nunca datos de muestra', () => {
    montar(null);
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos abrir el estudio');
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('en vivo', () => {
  it('tras recargar retoma el mismo live sin volver a iniciarlo', async () => {
    const fuente = nuevaFuente();
    const { liveId } = await abrirLive(fuente);
    const preparar = vi.spyOn(fuente, 'prepararCanal');
    const iniciar = vi.spyOn(fuente, 'iniciar');
    montar(fuente);
    await retomar();
    expect(preparar).toHaveBeenCalledWith(liveId);
    expect(iniciar).not.toHaveBeenCalled();
  });

  it('muestra, oculta y cambia el precio de un producto', async () => {
    const fuente = nuevaFuente();
    const { liveId, items } = await abrirLive(fuente);
    montar(fuente);
    await retomar();
    fireEvent.click(screen.getByRole('button', { name: /^Mostrar Lámpara de mesa/ }));
    await waitFor(async () => expect((await fuente.obtener(liveId))!.productoMostradoId).toBe(items[1].id));
    fireEvent.click(await screen.findByRole('button', { name: 'Ocultar producto' }));
    await waitFor(async () => expect((await fuente.obtener(liveId))!.productoMostradoId).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: /^Mostrar Sillón/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar precio' }));
    const dialogo = screen.getByRole('dialog', { name: 'Cambiar precio' });
    expect(dialogo).toHaveTextContent('superar la puja más alta: Bs 480');
    fireEvent.change(within(dialogo).getByLabelText('Precio en bolivianos'), { target: { value: '700' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar precio' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await fuente.obtener(liveId))!.productos[0].precio).toBe(700);
  });

  const escribir = (texto: string) => {
    const campo = screen.getByLabelText('Mensaje para el chat');
    fireEvent.change(campo, { target: { value: texto } });
    fireEvent.submit(campo.closest('form')!);
    return campo;
  };

  it('el vendedor escribe en el chat', async () => {
    const fuente = nuevaFuente();
    const { liveId } = await abrirLive(fuente);
    const enviar = vi.spyOn(fuente, 'enviarMensaje');
    montar(fuente);
    await retomar();
    const campo = escribir('  Sí, entregamos ahí  ');
    fireEvent.submit(campo.closest('form')!);
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Chat' })).getByText(/Sí, entregamos ahí/)).toHaveTextContent('Vos'));
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledWith(liveId, 'Sí, entregamos ahí');
    expect(campo).toHaveValue('');
    escribir('   ');
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('si el mensaje no sale lo dice y conserva el texto', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    const enviar = vi.spyOn(fuente, 'enviarMensaje');
    enviar.mockResolvedValueOnce({ ok: false, codigo: 'LIMITE_MENSAJES', error: 'Estás escribiendo muy rápido.' });
    montar(fuente);
    await retomar();
    const campo = escribir('Hola');
    expect(await screen.findByText('Estás escribiendo muy rápido.')).toHaveAttribute('role', 'alert');
    expect(campo).toHaveValue('Hola');
    enviar.mockRejectedValueOnce(new Error('sin red'));
    escribir('Hola');
    expect(await screen.findByText(/Fijate en el chat/)).toHaveAttribute('role', 'alert');
    expect(campo).toHaveValue('Hola');
  });

  it('muestra el chat y oculta un mensaje', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    const ocultar = vi.spyOn(fuente, 'ocultarMensaje');
    montar(fuente);
    await retomar();
    fireEvent.click(await screen.findByRole('button', { name: 'Ocultar mensaje de Carla M.' }));
    expect(ocultar).toHaveBeenCalledWith('m1');
    await waitFor(() => expect(screen.queryByText('¿Entregás en el Plan 3000?')).toBeNull());
  });

  it('confirma un pago solo después de marcar que la plata llegó', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    let abiertas = [reserva({ pagoReportadoEn: new Date().toISOString() }), reserva({ id: 'r2', compradorNombre: 'Carla M.' })];
    fuente.reservas = async () => abiertas;
    fuente.confirmarPago = vi.fn(async (id: string) => { abiertas = abiertas.filter((r) => r.id !== id); return { ok: true as const }; });
    montar(fuente);
    const cola = await screen.findByRole('region', { name: /Por cobrar \(2\)/ });
    expect(within(cola).getByText(/Avisó que pagó/)).toBeInTheDocument();
    expect(within(cola).getByText(/Todavía no avisó el pago/)).toBeInTheDocument();
    expect(within(cola).getAllByText(/^(10:00|9:59)$/)).toHaveLength(2);
    fireEvent.click(within(cola).getByRole('button', { name: 'Confirmar pago de Rodrigo G.' }));
    const dialogo = screen.getByRole('dialog', { name: '¿Te llegó la plata?' });
    expect(dialogo).toHaveTextContent('Confirmá solo si ya te llegó la plata');
    expect(dialogo).toHaveTextContent('No se puede deshacer');
    expect(dialogo).toHaveTextContent('la subasta se cancela y avisamos a quienes pujaron');
    const confirmar = within(dialogo).getByRole('button', { name: 'Confirmar venta' });
    expect(confirmar).toBeDisabled();
    fireEvent.click(within(dialogo).getByRole('checkbox', { name: /ya recibí Bs 650/i }));
    fireEvent.click(confirmar);
    expect(await screen.findByRole('region', { name: /Por cobrar \(1\)/ })).toBeInTheDocument();
    expect(fuente.confirmarPago).toHaveBeenCalledWith('r1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('explica una reserva que venció al confirmar', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    fuente.reservas = async () => [reserva()];
    fuente.confirmarPago = async () => ({ ok: false, codigo: 'RESERVA_VENCIDA', error: 'La reserva venció.' });
    montar(fuente);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar pago de Rodrigo G.' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /ya recibí/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar venta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('tenés que devolvérsela a Rodrigo G.');
    expect(screen.queryByRole('button', { name: 'Confirmar venta' })).toBeNull();
  });

  it('advierte sin bloquear cuando avisaron el pago y queda poco', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    fuente.reservas = async () => [reserva({ pagoReportadoEn: new Date().toISOString(), venceEn: new Date(Date.now() + 100_000).toISOString() })];
    montar(fuente);
    expect(await screen.findByRole('alert')).toHaveTextContent('Rodrigo G. avisó que pagó y se le acaba el tiempo');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('advierte antes de salir solo mientras transmite', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    await screen.findByRole('button', { name: 'Retomar transmisión' });
    const antes = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(antes);
    expect(antes.defaultPrevented).toBe(false);
    await retomar();
    const durante = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(durante);
    expect(durante.defaultPrevented).toBe(true);
  });

  it('silencia el micrófono', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    await retomar();
    const boton = screen.getByRole('button', { name: 'Silenciar micrófono' });
    fireEvent.click(boton);
    expect(boton).toHaveAttribute('aria-pressed', 'true');
    expect(pistas.find((p) => p.kind === 'audio')!.enabled).toBe(false);
  });

  it('pide confirmación para terminar y deja cobrar las reservas abiertas', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    fuente.reservas = async () => [reserva()];
    montar(fuente);
    await retomar();
    fireEvent.click(screen.getByRole('button', { name: 'Terminar' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: '¿Terminar el live?' })).getByRole('button', { name: 'Terminar live' }));
    expect(await screen.findByRole('heading', { name: 'Tu live terminó' })).toBeInTheDocument();
    expect(emisor.destruir).toHaveBeenCalled();
    expect(pistas.every((p) => p.stop.mock.calls.length > 0)).toBe(true);
    expect(screen.getByRole('button', { name: 'Confirmar pago de Rodrigo G.' })).toBeEnabled();
  });

  it('apaga la cámara y lo dice si moderación corta el live', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    let habilitada = true;
    fuente.habilitada = async () => habilitada;
    montar(fuente);
    await retomar();
    habilitada = false;
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(await screen.findByText(/Tu cuenta está suspendida/)).toBeInTheDocument();
    expect(emisor.destruir).toHaveBeenCalled();
    expect(pistas.every((p) => p.stop.mock.calls.length > 0)).toBe(true);
  });

  it('apaga la cámara si el live se finaliza desde otro lado', async () => {
    const fuente = nuevaFuente();
    const { liveId } = await abrirLive(fuente);
    montar(fuente);
    await retomar();
    await act(async () => void (await fuente.finalizar(liveId)));
    expect(await screen.findByRole('heading', { name: 'Tu live terminó' })).toBeInTheDocument();
    expect(screen.getByText(/Apagamos la cámara/)).toBeInTheDocument();
    expect(pistas.every((p) => p.stop.mock.calls.length > 0)).toBe(true);
  });

  it('avisa que en segundo plano el video puede cortarse', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    await retomar();
    const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    visible.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(screen.getByText(/estuvo en segundo plano/)).toBeInTheDocument();
  });
});

const vencida = (cambios: Partial<ReservaVencida> = {}): ReservaVencida => ({
  id: 'r1', titulo: 'Sillón tapizado azul', precio: 650, moneda: 'BOB', pagoReportado: false, compradorNombre: null, ...cambios,
});

/** Una fuente con reservas que el test mueve a mano; `avisar` hace releer como Realtime. */
async function conReservas() {
  const fuente = nuevaFuente();
  const live = await abrirLive(fuente);
  const datos = { abiertas: [] as ReservaVendedor[], vencidas: [] as ReservaVencida[] };
  fuente.reservas = async () => datos.abiertas;
  fuente.vencidas = async () => datos.vencidas;
  const avisar = () => act(async () => void window.dispatchEvent(new Event('online')));
  return { fuente, datos, avisar, ...live };
}

describe('reserva vencida', () => {
  it('deja un aviso con comprador, producto y monto hasta que se descarta, también tras recargar', async () => {
    const { fuente, datos, avisar } = await conReservas();
    datos.abiertas = [reserva()];
    const primera = montar(fuente);
    await screen.findByRole('region', { name: /Por cobrar/ });
    datos.abiertas = [];
    datos.vencidas = [vencida()];
    await avisar();
    const aviso = await screen.findByRole('region', { name: 'Reservas vencidas' });
    expect(aviso).toHaveTextContent('Venció la reserva de Rodrigo G. por Sillón tapizado azul (Bs 650). El producto volvió a estar en venta.');
    expect(aviso).not.toHaveTextContent('Revisá si te llegó la plata');
    primera.unmount();
    const segunda = montar(fuente);
    expect(await screen.findByRole('region', { name: 'Reservas vencidas' })).toHaveTextContent('Rodrigo G.');
    fireEvent.click(screen.getByRole('button', { name: 'Entendido, quitar aviso de Sillón tapizado azul' }));
    expect(screen.queryByRole('region', { name: 'Reservas vencidas' })).toBeNull();
    segunda.unmount();
    montar(fuente);
    await screen.findByRole('button', { name: 'Retomar transmisión' });
    expect(screen.queryByRole('region', { name: 'Reservas vencidas' })).toBeNull();
  });

  it('es más fuerte si el comprador avisó que pagó, aunque venciera sin la pantalla abierta', async () => {
    const { fuente, datos } = await conReservas();
    datos.vencidas = [vencida({ pagoReportado: true })];
    montar(fuente);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Un comprador avisó que pagó Bs 650 por Sillón tapizado azul, pero la reserva venció sin tu confirmación. El producto volvió a estar en venta: revisá si te llegó la plata.',
    );
  });

  it('una reserva que soltó el comprador no se muestra como vencida', async () => {
    const { fuente, datos, avisar } = await conReservas();
    datos.abiertas = [reserva()];
    montar(fuente);
    await screen.findByRole('region', { name: /Por cobrar/ });
    datos.abiertas = [];
    await avisar();
    await waitFor(() => expect(screen.queryByRole('region', { name: /Por cobrar/ })).toBeNull());
    expect(screen.queryByText(/Venció la reserva/)).toBeNull();
  });

  it('el diálogo abierto dice que la reserva se cerró y deja de ofrecer la venta', async () => {
    const { fuente, datos, avisar } = await conReservas();
    datos.abiertas = [reserva()];
    montar(fuente);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar pago de Rodrigo G.' }));
    datos.abiertas = [];
    await avisar();
    const dialogo = screen.getByRole('dialog', { name: '¿Te llegó la plata?' });
    await waitFor(() => expect(dialogo).toHaveTextContent('Esta reserva ya se cerró'));
    expect(within(dialogo).queryByRole('button', { name: 'Confirmar venta' })).toBeNull();
  });

  describe('si se pierde la respuesta de la confirmación', () => {
    const sinRespuesta = { ok: false as const, codigo: null, error: 'Sin respuesta.' };
    async function confirmarSinRespuesta(respuesta: () => Promise<Resultado>, cambios: Partial<ReservaVendedor> = {}) {
      const t = await conReservas();
      t.datos.abiertas = [reserva(cambios)];
      t.fuente.confirmarPago = vi.fn(respuesta);
      montar(t.fuente);
      await abrirPago();
      fireEvent.click(screen.getByRole('checkbox', { name: /ya recibí/i }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar venta' }));
      return t;
    }
    const abrirPago = async () => fireEvent.click(await screen.findByRole('button', { name: 'Confirmar pago de Rodrigo G.' }));

    it.each([
      ['lanza', async () => { throw new Error('sin red'); }],
      ['no trae código', async () => sinRespuesta],
    ])('%s y la reserva se cierra: no niega la venta', async (_caso, respuesta) => {
      const { datos, avisar } = await confirmarSinRespuesta(respuesta);
      await screen.findByRole('alert');
      datos.abiertas = [];
      await avisar();
      const dialogo = screen.getByRole('dialog', { name: '¿Te llegó la plata?' });
      await waitFor(() => expect(dialogo).toHaveTextContent('puede haber quedado registrada'));
      expect(dialogo).toHaveTextContent('Ventas en lives');
      expect(dialogo).not.toHaveTextContent(/no se registró|No quedó registrada/);
    });

    it('y reintentar encuentra la reserva cerrada, tampoco la niega', async () => {
      const respuestas: Resultado[] = [sinRespuesta, { ok: false, codigo: 'RESERVA_CERRADA', error: 'La reserva ya está cerrada.' }];
      await confirmarSinRespuesta(async () => respuestas.shift()!);
      await screen.findByText('Sin respuesta.');
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar venta' }));
      expect(await screen.findByText(/puede haber quedado registrada/)).toBeInTheDocument();
    });

    it('y se acaba el tiempo, deja reintentar, también al volver a abrir', async () => {
      await confirmarSinRespuesta(async () => sinRespuesta, { venceEn: new Date(Date.now() + 1500).toISOString() });
      await screen.findByText('Sin respuesta.');
      fireEvent.click(screen.getByRole('button', { name: 'Todavía no' }));
      await abrirPago();
      await new Promise((r) => setTimeout(r, 2600));
      expect(screen.getByRole('dialog')).not.toHaveTextContent('No quedó registrada');
      expect(screen.getByRole('button', { name: 'Confirmar venta' })).toBeInTheDocument();
    });
  });
});

describe('cámara o micrófono perdidos', () => {
  const perder = (kind: string) => act(async () => pistas.find((p) => p.kind === kind)!.alTerminar());

  it.each([
    ['video', 'audio', 'Sin cámara', /no te ven\./, 'Recuperar cámara'],
    ['audio', 'video', 'Sin micrófono', /no te escuchan\./, 'Recuperar micrófono'],
  ])('al perder %s lo dice, conserva %s y deja recuperarlo', async (perdido, otro, rotulo, mensaje, boton) => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    await retomar();
    await perder(perdido);
    expect(screen.queryByText('En vivo')).toBeNull();
    expect(screen.getByText(rotulo)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(mensaje);
    expect(pistas.find((p) => p.kind === otro)!.stop).not.toHaveBeenCalled();
    expect((await fuente.liveAbierto())!.estado).toBe('en_vivo');
    expect(screen.getByRole('button', { name: /^Mostrar Lámpara/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: boton }));
    await waitFor(() => expect(screen.getByText('En vivo')).toBeInTheDocument());
    expect(getUserMedia.mock.lastCall![0]).toMatchObject({ [otro]: false });
    expect(pistas.find((p) => p.kind === otro)!.stop).not.toHaveBeenCalled();
    expect(emisor.cambiarMedios).toHaveBeenCalled();
  });

  it('al perder los dos dice que no lo ven ni lo escuchan', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    await retomar();
    await perder('video');
    await perder('audio');
    expect(screen.getByRole('alert')).toHaveTextContent('no te ven ni te escuchan');
    expect(screen.queryByText('En vivo')).toBeNull();
    expect((await fuente.liveAbierto())!.estado).toBe('en_vivo');
  });

  it('al perder los dos no insiste con los dispositivos elegidos, que pueden estar desconectados', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    await retomar();
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar de cámara' }));
    await waitFor(() => expect(getUserMedia.mock.lastCall![0]).toMatchObject({ video: { deviceId: { exact: 'c2' } } }));
    const puestas = pistas.slice(-2);
    await screen.findByText('En vivo');
    for (const pista of puestas) await act(async () => pista.alTerminar());
    fireEvent.click(screen.getByRole('button', { name: 'Recuperar cámara y micrófono' }));
    await waitFor(() => expect(getUserMedia.mock.lastCall![0]).toMatchObject({ video: { facingMode: 'user' }, audio: true }));
    expect(getUserMedia.mock.lastCall![0]!.video).not.toHaveProperty('deviceId');
  });
});

describe('foco al aire', () => {
  it('deja inerte lo de afuera del estudio y lo devuelve al salir', async () => {
    const menu = document.body.appendChild(document.createElement('nav'));
    menu.innerHTML = '<a href="/subastas">Subastas</a>';
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    const vista = montar(fuente);
    await screen.findByRole('button', { name: 'Retomar transmisión' });
    await waitFor(() => expect(menu).toHaveAttribute('inert'));
    vista.unmount();
    expect(menu).not.toHaveAttribute('inert');
    menu.remove();
  });
});

describe('dos pestañas', () => {
  const otra = () => new BroadcastChannel('remata-estudio');

  it('avisa que retomar es tomar el control', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    expect(await screen.findByText(/otra pestaña o en otro dispositivo/)).toBeInTheDocument();
  });

  it('avisa a las otras al tomar el control y deja de emitir si otra lo toma', async () => {
    const fuente = nuevaFuente();
    const { liveId } = await abrirLive(fuente);
    const canal = otra();
    const recibidos: unknown[] = [];
    canal.onmessage = (e) => recibidos.push(e.data);
    montar(fuente);
    await retomar();
    await waitFor(() => expect(recibidos).toContainEqual(expect.objectContaining({ tipo: 'tomo', liveId })));
    canal.postMessage({ tipo: 'tomo', liveId });
    expect(await screen.findByText(/Esta pestaña dejó de transmitir/)).toBeInTheDocument();
    expect(screen.queryByText('En vivo')).toBeNull();
    expect(emisor.destruir).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Transmitir desde esta pestaña' })).toBeEnabled();
    canal.postMessage({ tipo: 'solte', liveId });
    expect(await screen.findByRole('button', { name: 'Retomar transmisión' })).toBeInTheDocument();
    expect(screen.queryByText(/Esta pestaña dejó de transmitir/)).toBeNull();
    canal.close();
  });

  it('una pantalla de preparar atrasada no toma un live que ya está al aire', async () => {
    const fuente = nuevaFuente();
    const { liveId } = await abrirLive(fuente, false);
    fuente.suscribirLive = () => () => {};
    montar(fuente);
    const salir = await screen.findByRole('button', { name: /Salir en vivo/ });
    await waitFor(() => expect(salir).toBeEnabled());
    await fuente.iniciar(liveId);
    const preparar = vi.spyOn(fuente, 'prepararCanal');
    fireEvent.click(salir);
    expect(await screen.findByRole('button', { name: 'Retomar transmisión' })).toBeInTheDocument();
    expect(preparar).not.toHaveBeenCalled();
    expect(screen.queryByText('En vivo')).toBeNull();
  });
});

describe('descartar un live preparado', () => {
  it('pide confirmación, lo finaliza y deja empezar de cero', async () => {
    const fuente = nuevaFuente();
    const { liveId } = await abrirLive(fuente, false);
    const finalizar = vi.spyOn(fuente, 'finalizar');
    montar(fuente);
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar este live' }));
    const dialogo = screen.getByRole('dialog', { name: '¿Descartar este live?' });
    expect(finalizar).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(screen.getByLabelText('Título del live')).toHaveValue(''));
    expect(finalizar).toHaveBeenCalledWith(liveId);
    expect(screen.queryByRole('heading', { name: 'Tu live terminó' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /Sillón/ })).not.toBeChecked();
    expect(await fuente.liveAbierto()).toBeNull();
  });
});

describe('preparar, estructura', () => {
  it('tiene una sola región principal que contiene el formulario', async () => {
    montar(nuevaFuente());
    const titulo = await screen.findByLabelText('Título del live');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toContainElement(titulo);
  });
});

describe('carga rápida', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:1'), revokeObjectURL: vi.fn() }));
  });

  const dialogoCarga = () => screen.getByRole('dialog', { name: 'Carga rápida' });
  async function llenar(titulo = 'Florero de cerámica') {
    const dialogo = dialogoCarga();
    const archivo = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    await act(async () => void fireEvent.change(within(dialogo).getByLabelText('Foto de la galería'), { target: { files: [archivo] } }));
    fireEvent.change(within(dialogo).getByLabelText('Título'), { target: { value: titulo } });
    fireEvent.change(within(dialogo).getByLabelText('Precio en bolivianos'), { target: { value: '80' } });
    fireEvent.change(within(dialogo).getByLabelText('Condición'), { target: { value: 'buen_estado' } });
  }
  const guardar = async (name = 'Guardar') => {
    await act(async () => void fireEvent.click(within(dialogoCarga()).getByRole('button', { name })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };
  const abrirCon = (name: string) => {
    const boton = screen.getByRole('button', { name });
    boton.focus();
    fireEvent.click(boton);
    return boton;
  };

  it('pide el título antes de abrirla, porque después no se puede cambiar', async () => {
    const fuente = nuevaFuente();
    const crear = vi.spyOn(fuente, 'crearLive');
    montar(fuente);
    const titulo = await screen.findByLabelText('Título del live');
    fireEvent.change(titulo, { target: { value: '   ' } });
    abrirCon('Cargar un producto nuevo');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(titulo).toHaveFocus();
    expect(titulo).toHaveAttribute('aria-invalid', 'true');
    expect(titulo).toHaveAccessibleDescription('Antes de cargar un producto, poné el título del live: después no se puede cambiar.');
    expect(crear).not.toHaveBeenCalled();
    fireEvent.change(titulo, { target: { value: 'Living' } });
    expect(titulo).not.toHaveAttribute('aria-invalid');
  });

  it('antes del live conserva título, marcas y precios, incluye el producto nuevo y descartar vacía todo', async () => {
    const fuente = nuevaFuente();
    const crear = vi.spyOn(fuente, 'crearLive');
    montar(fuente);
    fireEvent.change(await screen.findByLabelText('Título del live'), { target: { value: 'Living' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Lámpara de mesa/ }));
    fireEvent.change(screen.getByLabelText('Precio en el live de Lámpara de mesa'), { target: { value: '110' } });
    const abridor = abrirCon('Cargar un producto nuevo');
    await llenar();
    await guardar();

    const nuevo = await screen.findByRole('checkbox', { name: /Florero de cerámica/ });
    expect(nuevo).toBeChecked();
    expect(nuevo).toBeDisabled();
    expect(screen.getByLabelText('Título del live')).toHaveValue('Living');
    expect(screen.getByLabelText('Título del live')).toHaveAttribute('readonly');
    expect(screen.getByRole('checkbox', { name: /Lámpara de mesa/ })).toBeChecked();
    expect(screen.getByLabelText('Precio en el live de Lámpara de mesa')).toHaveValue(110);
    expect(abridor).toHaveFocus();
    expect(crear).toHaveBeenCalledTimes(1);
    expect(crear).toHaveBeenCalledWith('Living');
    expect(screen.getByRole('button', { name: 'Salir en vivo con 2 productos' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Descartar este live' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(screen.getByLabelText('Título del live')).toHaveValue(''));
    expect(screen.getByRole('checkbox', { name: /Lámpara de mesa/ })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Florero/ })).not.toBeChecked();
  });

  it('al aire agrega con Guardar sin cortar la transmisión y muestra con Guardar y mostrar', async () => {
    const fuente = nuevaFuente();
    const { liveId, items } = await abrirLive(fuente);
    const crear = vi.spyOn(fuente, 'crearLive');
    montar(fuente);
    await retomar();
    const abridor = abrirCon('Cargar nuevo');
    expect(within(dialogoCarga()).getByRole('button', { name: 'Sacar foto con la cámara del live' })).toBeInTheDocument();
    await llenar();
    await guardar();
    expect(await screen.findByRole('button', { name: /^Mostrar Florero de cerámica/ })).toBeInTheDocument();
    expect((await fuente.obtener(liveId))!.productoMostradoId).toBe(items[0].id);
    expect(abridor).toHaveFocus();
    expect(screen.getByText('En vivo')).toBeInTheDocument();
    expect(emisor.destruir).not.toHaveBeenCalled();
    expect(pistas.every((p) => p.stop.mock.calls.length === 0)).toBe(true);

    abrirCon('Cargar nuevo');
    await llenar('Cuadro al óleo');
    await guardar('Guardar y mostrar');
    expect(await screen.findByRole('heading', { name: 'Cuadro al óleo' })).toBeInTheDocument();
    const live = (await fuente.obtener(liveId))!;
    expect(live.productoMostradoId).toBe(live.productos.at(-1)!.id);
    expect(crear).not.toHaveBeenCalled();
  });

  it('desde el catálogo reemplaza esa hoja y al cerrar vuelve a Agregar', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    await retomar();
    const agregar = abrirCon('Agregar');
    abrirCon('Cargar un producto nuevo');
    expect(screen.queryByRole('dialog', { name: 'Agregar de tu catálogo' })).toBeNull();
    fireEvent.click(within(dialogoCarga()).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(agregar).toHaveFocus();
  });

  it('sube la foto a la carpeta del vendedor', async () => {
    const usuario = '22222222-2222-4222-8222-222222222222';
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    const subir = vi.spyOn(fuente.serviciosCarga!, 'subir');
    render(<Estudio userId={usuario} ahoraServidor={Date.now()} fuente={fuente} crearEmisor={crearEmisor} />);
    await retomar();
    abrirCon('Cargar nuevo');
    await llenar();
    await guardar();
    expect(subir).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${usuario}/`)), expect.any(Blob));
  });

  it('sin video no ofrece sacar la foto con la cámara del live', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    await retomar();
    await act(async () => pistas.find((p) => p.kind === 'video')!.alTerminar());
    abrirCon('Cargar nuevo');
    expect(within(dialogoCarga()).queryByRole('button', { name: /Sacar foto/ })).toBeNull();
    expect(within(dialogoCarga()).getByRole('button', { name: 'Elegir de la galería' })).toBeInTheDocument();
  });

  it('volver atrás no la reemplaza ni pierde lo escrito', async () => {
    const fuente = nuevaFuente();
    await abrirLive(fuente);
    montar(fuente);
    await retomar();
    abrirCon('Cargar nuevo');
    await llenar();
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(within(dialogoCarga()).getByLabelText('Título')).toHaveValue('Florero de cerámica');
    expect(screen.queryByRole('dialog', { name: '¿Terminar el live?' })).toBeNull();
  });

  it('si el live termina con ella abierta, el foco queda en la pantalla', async () => {
    const fuente = nuevaFuente();
    const { liveId } = await abrirLive(fuente);
    montar(fuente);
    await retomar();
    abrirCon('Cargar nuevo');
    await act(async () => void (await fuente.finalizar(liveId)));
    await screen.findByRole('heading', { name: 'Tu live terminó' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('main')).toContainElement(document.activeElement as HTMLElement);
  });
});
