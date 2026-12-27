import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatosCompra } from '@/lib/entrega/paso-comprador';
import type { Compra } from '@/lib/recepcion/leer';

const { leer, llamar, accion, avisar } = vi.hoisted(() => ({
  leer: vi.fn(), llamar: vi.fn(), accion: vi.fn(), avisar: { fn: () => {} },
}));
vi.mock('@/lib/entrega/leer-comprador', () => ({ leerEntregaCompra: leer }));
vi.mock('@/lib/entrega/rpc', () => ({ llamar }));
vi.mock('@/lib/evidencia/fuente', () => ({
  evidenciaDelNavegador: () => ({ suscribir: (_c: unknown, fn: () => void) => ((avisar.fn = fn), () => {}), accion, subir: vi.fn(), bajar: async () => null }),
}));
vi.mock('@/lib/cobros/imagen', () => ({ prepararFoto: async () => new Blob(['jpg'], { type: 'image/jpeg' }) }));
vi.mock('@/lib/lives/feed/reloj', () => ({
  crearReloj: () => ({ ahora: () => Date.now(), ajustar: () => {} }),
  sincronizarConServidor: async () => {},
}));

import { EntregaComprador } from './entrega-comprador';

const enMinutos = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const compra = (extra: Partial<Compra> = {}): Compra => ({
  orden: { estado: 'pago_confirmado' }, pago: { monto: 300, moneda: 'BOB', pagado_en: enMinutos(-60) },
  devuelta: false, fase: 'camino', entrega: null, reclamo: null, resolucion: null, ...extra,
});
const reclamo = (motivo = 'roto') => ({
  motivo, texto: null, fotos: [], estado: 'abierto', created_at: enMinutos(-1), vendedor_vence_en: enMinutos(1440),
  remata_vence_en: enMinutos(2880), version_texto: null, version_fotos: [], version_en: null,
});

type Cambios = Partial<DatosCompra>;
const punto = (inicio = enMinutos(1440), fin = enMinutos(1560)) => ({ forma: 'punto' as const, horario: inicio, horario_fin: fin, lugar: 'Plaza 24 de Septiembre' });
const coordinar = { forma: 'coordinar' as const, horario: null, horario_fin: null, lugar: null };
const datos = (cambios: Cambios = {}): DatosCompra => ({
  orden: { estado: 'pago_confirmado', live: false }, pagosActivos: true, monto: 300, compra: compra(), coordinacion: punto(), ...cambios,
});

// Sábado 2 de enero en La Paz.
const ENTREGAS = [{ punto_id: 'p1', inicio: '2027-01-02T14:00:00Z', fin: '2027-01-02T16:00:00Z', lugar: 'Plaza 24 de Septiembre' }];
let entregas: typeof ENTREGAS;

async function abrir(d: DatosCompra) {
  leer.mockResolvedValue(d);
  render(<EntregaComprador ordenId="o1" usuarioId="u1" subastaId="s1" titulo="Lámpara de pie" vendedor="Valeria Rojas" calificar={<p>calificar</p>} />);
  await screen.findByRole('heading', { level: 1 });
}
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
const texto = () => document.body.textContent ?? '';
const boton = (name: string | RegExp) => screen.getByRole('button', { name });
const sinBoton = (name: string | RegExp) => expect(screen.queryByRole('button', { name })).toBeNull();
const releer = () => act(async () => { avisar.fn(); });
const enviadas = () => llamar.mock.calls.filter(([f]) => f !== 'entregas_disponibles' && f !== 'contacto_orden');
const pedidos = (funcion: string) => llamar.mock.calls.filter(([f]) => f === funcion);
const respuestaRpc = async (f: string) => ({
  ok: true, data: f === 'entregas_disponibles' ? { habilitada: true, entregas } : f === 'contacto_orden' ? { telefono: '59171234567' } : {},
});

beforeEach(() => {
  entregas = ENTREGAS;
  llamar.mockImplementation(respuestaRpc);
  accion.mockResolvedValue({ ok: true, data: {} });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

const sinElegir = (extra: Cambios = {}) => datos({ coordinacion: null, ...extra });
const opcion = (name: RegExp) => screen.findByRole('radio', { name });

describe('¿Cómo lo recibís?', () => {
  it('elige una fecha y la manda una sola vez', async () => {
    await abrir(sinElegir());
    expect(titulo()).toBe('¿Cómo lo recibís?');
    const fecha = await opcion(/Sábado 2, de 10:00 a 12:00.*Plaza 24 de Septiembre/);
    expect(texto()).toContain('Coordiná con Valeria un Yango o pasá a recogerlo. El envío lo arreglan entre ustedes.');
    expect(pedidos('contacto_orden')).toHaveLength(0);
    fireEvent.click(boton('Confirmar'));
    expect(screen.getByRole('alert').textContent).toBe('Elegí cómo recibirlo.');
    fireEvent.click(fecha);
    leer.mockResolvedValue(datos());
    fireEvent.click(boton('Confirmar'));
    fireEvent.click(boton('Confirmar'));
    await waitFor(() => expect(titulo()).toContain('Elegiste'));
    expect(enviadas()).toEqual([['elegir_entrega', { p_orden_id: 'o1', p_forma: 'punto', p_punto_id: 'p1', p_inicio: ENTREGAS[0]!.inicio }]]);
  });

  it('sin puntos solo queda coordinar, ya marcado', async () => {
    entregas = [];
    await abrir(sinElegir());
    expect((await opcion(/No quiero esperar/) as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    fireEvent.click(boton('Confirmar'));
    await waitFor(() => expect(enviadas()).toEqual([['elegir_entrega', { p_orden_id: 'o1', p_forma: 'coordinar', p_punto_id: null, p_inicio: null }]]));
  });

  it('un corte al buscar no ofrece nada y deja reintentar', async () => {
    llamar.mockResolvedValue({ ok: false, codigo: null, mensaje: 'Revisá tu conexión.' });
    await abrir(sinElegir());
    await screen.findByText('Revisá tu conexión.');
    expect(screen.queryByRole('radio')).toBeNull();
    llamar.mockImplementation(respuestaRpc);
    fireEvent.click(boton('Reintentar'));
    expect(await opcion(/Sábado 2/)).toBeTruthy();
  });

  it('si la fecha ya no está, muestra el motivo y vuelve a buscar', async () => {
    await abrir(sinElegir());
    fireEvent.click(await opcion(/Sábado 2/));
    llamar.mockImplementation(async (f: string) => f === 'elegir_entrega'
      ? { ok: false, codigo: 'ENTREGA_NO_DISPONIBLE', mensaje: 'Esa entrega ya no está.' } : respuestaRpc(f));
    fireEvent.click(boton('Confirmar'));
    await screen.findByText('Esa entrega ya no está.');
    await waitFor(() => expect(pedidos('entregas_disponibles')).toHaveLength(2));
  });
});

describe('antes de recibir', () => {
  it('falta pagar lleva a la orden donde se paga, sin elegir ni escribir', async () => {
    await abrir(datos({ compra: null, coordinacion: null, orden: { estado: 'pago_pendiente', live: false } }));
    expect(titulo()).toBe('Falta pagar');
    expect(screen.getByRole('link', { name: 'Pagar Bs 300' }).getAttribute('href')).toBe('/mis-ordenes/s1');
    expect(llamar).not.toHaveBeenCalled();
    sinBoton(/recibí|llegó/);
  });

  it('con punto elegido: resumen, WhatsApp y cambiar', async () => {
    await abrir(datos());
    expect(titulo()).toMatch(/^Elegiste el /);
    expect(texto()).toContain('Plaza 24 de Septiembre');
    expect((await screen.findByRole('link', { name: 'Escribirle por WhatsApp' })).getAttribute('href')).toContain('https://wa.me/59171234567?text=');
    sinBoton('Ya lo recibí');
    fireEvent.click(boton('Cambiar'));
    expect(titulo()).toBe('¿Cómo lo recibís?');
    fireEvent.click(boton('Dejar como está'));
    expect(titulo()).toMatch(/^Elegiste el /);
  });

  it('coordinando: "Ya lo recibí" confirma que se le paga a quien vende', async () => {
    await abrir(datos({ coordinacion: coordinar }));
    expect(titulo()).toBe('Coordinen por WhatsApp');
    fireEvent.click(boton('Ya lo recibí'));
    expect(screen.getByRole('dialog').textContent).toContain('¿Ya tenés el producto?Al confirmar, le pagamos a Valeria.');
    fireEvent.click(boton('Sí, confirmar'));
    await waitFor(() => expect(enviadas()).toEqual([['confirmar_recepcion', { p_orden_id: 'o1' }]]));
  });

  it('pasada la franja se puede avisar que no llegó', async () => {
    await abrir(datos({ coordinacion: punto(enMinutos(-180), enMinutos(-60)) }));
    expect(boton('Ya lo recibí')).toBeTruthy();
    fireEvent.click(boton('Todavía no me llegó'));
    await waitFor(() => expect(enviadas()).toEqual([['informar_no_llego', { p_orden_id: 'o1' }]]));
  });
});

describe('respuesta', () => {
  const entrega = (libera = enMinutos(1440)) => ({ foto_path: null, registrada_en: enMinutos(-5), libera_en: libera });
  const entregada = (libera?: string) => datos({ compra: compra({ fase: 'entregado', entrega: entrega(libera) }) });

  it('“Sí, me llegó” pide una confirmación antes de ordenar el pago', async () => {
    await abrir(entregada());
    expect(titulo()).toBe('¿Te llegó tu producto?');
    expect(screen.queryByRole('img')).toBeNull();
    const abre = boton('Sí, me llegó');
    abre.focus();
    fireEvent.click(abre);
    expect(screen.getByRole('dialog').textContent).toContain('Después no vas a poder reclamar.');
    fireEvent.click(boton('Volver'));
    expect(document.activeElement).toBe(abre);
    expect(llamar).not.toHaveBeenCalled();
    fireEvent.click(abre);
    leer.mockResolvedValue(datos({ compra: compra({ fase: 'terminado', entrega: entrega() }) }));
    const si = boton('Sí, confirmar');
    fireEvent.click(si);
    fireEvent.click(si);
    await waitFor(() => expect(titulo()).toBe('¡Que lo disfrutes!'));
    expect(llamar.mock.calls).toEqual([['confirmar_recepcion', { p_orden_id: 'o1' }]]);
    expect(screen.getByText('calificar')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('“Todavía no” avisa con un toque', async () => {
    await abrir(entregada());
    leer.mockResolvedValue(datos({ compra: compra({ fase: 'revision', reclamo: reclamo('no_llego') }) }));
    fireEvent.click(boton('Todavía no'));
    await waitFor(() => expect(titulo()).toBe('Frenamos el pago'));
    expect(llamar.mock.calls).toEqual([['informar_no_llego', { p_orden_id: 'o1' }]]);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(boton('Ya me llegó')).toBeTruthy();
  });

  it('pasadas las 24 horas lo revisa Remata y todavía se puede reclamar', async () => {
    await abrir(entregada(enMinutos(-1)));
    expect(texto()).toContain('Remata lo revisa');
    expect(texto()).not.toMatch(/ya no podés|cobra solo|se libera/);
    expect(boton('Llegó con un problema')).toBeTruthy();
  });

  it('reclamo: pide motivo, texto y foto, y sigue abierto ante una relectura', async () => {
    await abrir(entregada());
    fireEvent.click(boton('Llegó con un problema'));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '¿Qué pasó?' }));
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    fireEvent.click(boton('Enviar reclamo'));
    expect(screen.getByText('Elegí qué pasó.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Llegó roto o no funciona'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'rajada' } });
    fireEvent.click(boton('Enviar reclamo'));
    expect(screen.getByText('Agregá al menos una foto.')).toBeTruthy();
    expect(accion).not.toHaveBeenCalled();
    await releer();
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('rajada');
  });

  it('si el caso se cierra con el formulario abierto, lo explica', async () => {
    await abrir(entregada());
    fireEvent.click(boton('Llegó con un problema'));
    leer.mockResolvedValue(datos({ compra: compra({ fase: 'terminado' }) }));
    await releer();
    await screen.findByText(/Esta compra ya se cerró/);
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(boton('Volver a la compra'));
    expect(titulo()).toBe('¡Que lo disfrutes!');
  });

  it('en revisión: versión del vendedor, agregar información y cerrarlo', async () => {
    await abrir(datos({ compra: compra({ fase: 'revision', entrega: entrega(), reclamo: { ...reclamo(), version_texto: 'Salió sana', version_en: enMinutos(0) } }) }));
    expect(titulo()).toBe('Estamos revisando tu reclamo');
    expect(screen.getByText('Salió sana')).toBeTruthy();
    expect(boton('Se arregló: ya me llegó')).toBeTruthy();
    fireEvent.click(boton('Agregar información'));
    fireEvent.click(boton('Enviar información'));
    expect(screen.getByText('Escribí qué querés agregar.')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'otra raya' } });
    fireEvent.click(boton('Enviar información'));
    await screen.findByText('Recibimos tu información.');
    expect(accion).toHaveBeenCalledWith('agregar_info_reclamo', { p_orden_id: 'o1', p_texto: 'otra raya', p_fotos: [] });
  });

  it('resolución y devolución', async () => {
    const resolucion = { decision: 'devolver_comprador' as const, explicacion: 'Llegó dañada.', created_at: enMinutos(0) };
    await abrir(datos({ compra: compra({ fase: 'devolucion', resolucion, reclamo: reclamo() }) }));
    expect(titulo()).toBe('Te devolvemos los Bs 300');
    expect(screen.getByText('Llegó dañada.')).toBeTruthy();
    leer.mockResolvedValue(datos({ compra: compra({ fase: 'devolucion', devuelta: true, resolucion }) }));
    await releer();
    await waitFor(() => expect(titulo()).toBe('Ya te devolvimos los Bs 300'));
  });
});

describe('lectura', () => {
  it('un fallo de red no es "no hay compra"', async () => {
    leer.mockRejectedValue(new Error('red'));
    render(<EntregaComprador ordenId="o1" usuarioId="u1" titulo="Lámpara" vendedor="Valeria" />);
    await screen.findByText('No pudimos cargar tu compra. Revisá tu conexión.');
    expect(screen.queryByText('No pudimos mostrar esta compra.')).toBeNull();
    leer.mockResolvedValue(null);
    fireEvent.click(boton('Reintentar'));
    await screen.findByText('No pudimos mostrar esta compra.');
  });
});

describe('plazo para pagar', () => {
  const sinPagar = (orden: Partial<DatosCompra['orden']>, extra: Cambios = {}) =>
    datos({ compra: null, coordinacion: null, orden: { estado: 'pago_pendiente', live: false, ...orden }, ...extra });

  it('dice hasta cuándo, en hora de Bolivia', async () => {
    await abrir(sinPagar({ vencePagoEn: '2099-01-02T22:31:00Z' }));
    expect(texto()).toContain('Pagá antes del viernes 2 a las 18:31. Si no, la compra se cancela.');
    expect(screen.getByRole('link', { name: 'Pagar Bs 300' })).toBeTruthy();
  });

  it('vencido no ofrece pagar', async () => {
    await abrir(sinPagar({ vencePagoEn: enMinutos(-1) }));
    expect(texto()).toContain('El plazo para pagar ya venció.');
    expect(screen.queryByRole('link', { name: /^Pagar/ })).toBeNull();
  });

  it('cancelada por falta de pago no se califica', async () => {
    await abrir(sinPagar({ estado: 'cancelada', sinPago: true }));
    expect(titulo()).toBe('Se canceló la compra');
    expect(texto()).toContain('No se pagó en 24 horas.');
    expect(screen.queryByText('calificar')).toBeNull();
  });

  it('un pago tardío se devuelve completo', async () => {
    await abrir(sinPagar({ estado: 'cancelada', sinPago: true }, { compra: compra({ orden: { estado: 'cancelada' }, fase: 'devolucion' }) }));
    expect(titulo()).toBe('Te devolvemos los Bs 300');
    expect(texto()).toContain('La compra se canceló y te devolvemos los Bs 300 completos.');
    expect(screen.queryByText('calificar')).toBeNull();
  });
});
