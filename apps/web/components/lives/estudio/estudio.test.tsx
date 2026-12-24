import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Estudio } from './estudio';
import type { CrearEmisor } from '@/lib/lives/estudio/emisor';
import { crearFuenteEstudioMock } from '@/lib/lives/estudio/fuente-mock';
import type { FuenteEstudio, ReservaVendedor } from '@/lib/lives/estudio/types';

vi.mock('@/lib/lives/actions', () => ({ prepararCanalLive: vi.fn(), finalizarLive: vi.fn() }));

const pistas: { stop: ReturnType<typeof vi.fn>; enabled: boolean; kind: string }[] = [];
function flujo() {
  const nuevas = ['video', 'audio'].map((kind) => ({ kind, enabled: true, stop: vi.fn(), addEventListener() {}, getSettings: () => ({}) }));
  pistas.push(...nuevas);
  return { getTracks: () => nuevas, getVideoTracks: () => [nuevas[0]], getAudioTracks: () => [nuevas[1]] };
}
const getUserMedia = vi.fn(async () => flujo());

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
  vi.stubGlobal('MediaStream', class { constructor(readonly t: unknown[]) {} });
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
