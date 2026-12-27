import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatosCompra } from '@/lib/entrega/paso-comprador';
import type { Compra } from '@/lib/recepcion/leer';

const { leer, llamar, accion, push, avisar } = vi.hoisted(() => ({
  leer: vi.fn(), llamar: vi.fn(), accion: vi.fn(), push: vi.fn(), avisar: { fn: () => {} },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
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

type Cambios = Partial<Omit<DatosCompra, 'envio' | 'coordinacion'>> & {
  horario?: string;
  coordinacion?: Partial<NonNullable<DatosCompra['coordinacion']>> | null;
  envio?: Partial<NonNullable<DatosCompra['envio']>> | null;
};
function datos({ horario = enMinutos(40), coordinacion = {}, envio = null, ...cambios }: Cambios = {}): DatosCompra {
  return {
    orden: { estado: 'pago_confirmado', live: false }, pagosActivos: true, monto: 300, compra: compra(), direccionRetiro: null,
    coordinacion: coordinacion && {
      modalidad: 'delivery', direccion: 'Calle Los Tajibos 120', horario, paga_envio: 'comprador',
      confirmado_comprador_en: 'x', confirmado_vendedor_en: 'x', revision: 1, ...coordinacion,
    },
    envio: envio && { id: 'e1', horario, paga: 'comprador', estado: 'por_cotizar', costo: null, falto: null, aprobado_en: null, ...envio },
    ...cambios,
  };
}
const sinElegir = (extra: Cambios = {}) =>
  datos({ coordinacion: null, compra: null, orden: { estado: 'pendiente_coordinacion', live: false }, ...extra });

// Dos días distintos en La Paz.
const HORARIOS = ['2027-01-04T22:00:00Z', '2027-01-04T23:00:00Z', '2027-01-05T13:00:00Z'];
let disponibles: Record<string, unknown>;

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
const elegirHora = async () => fireEvent.click(await screen.findByRole('radio', { name: '18:00 a 19:00' }));
const enviadas = () => llamar.mock.calls.filter(([f]) => f !== 'horarios_disponibles');

beforeEach(() => {
  disponibles = { configurado: true, paga: 'comprador', retiro_en_persona: false, horarios: HORARIOS };
  llamar.mockImplementation(async (f: string) => ({ ok: true, data: f === 'horarios_disponibles' ? disponibles : {} }));
  accion.mockResolvedValue({ ok: true, data: {} });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

describe('elegir horario', () => {
  it('subasta: dirección, día y hora; dice quién paga, confirma una vez y va al QR', async () => {
    await abrir(sinElegir());
    expect(titulo()).toBe('¿Cuándo te lo mandamos?');
    await elegirHora();
    expect(screen.queryByRole('radio', { name: '09:00 a 10:00' })).toBeNull();
    expect(texto()).toContain('El Yango se lo pagás al repartidor.');
    expect(screen.queryByRole('radio', { name: 'Lo retiro yo' })).toBeNull();
    const confirmar = boton('Confirmar y pagar Bs 300');
    fireEvent.click(confirmar);
    expect(screen.getByRole('alert').textContent).toBe('Escribí tu dirección.');
    fireEvent.change(screen.getByLabelText('Tu dirección'), { target: { value: ' Av. Busch 1 ' } });
    fireEvent.click(confirmar);
    fireEvent.click(confirmar);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/mis-ordenes/s1'));
    expect(enviadas()).toEqual([['elegir_horario', { p_orden_id: 'o1', p_modalidad: 'delivery', p_direccion: 'Av. Busch 1', p_horario: HORARIOS[0] }]]);
  });

  it('cambiar de día borra la hora elegida', async () => {
    await abrir(sinElegir());
    await elegirHora();
    fireEvent.click(screen.getByRole('radio', { name: 'Martes 5' }));
    expect((screen.getByRole('radio', { name: '09:00 a 10:00' }) as HTMLInputElement).checked).toBe(false);
  });

  it('retiro en persona solo si se ofrece; sin dirección', async () => {
    disponibles = { ...disponibles, retiro_en_persona: true, paga: 'vendedor' };
    await abrir(sinElegir());
    await elegirHora();
    expect(texto()).toContain('Envío gratis. El Yango lo paga Valeria.');
    fireEvent.click(screen.getByRole('radio', { name: 'Lo retiro yo' }));
    expect(screen.queryByLabelText('Tu dirección')).toBeNull();
    fireEvent.click(boton('Confirmar y pagar Bs 300'));
    await waitFor(() => expect(enviadas()).toHaveLength(1));
    expect(enviadas()[0]![1]).toMatchObject({ p_modalidad: 'pickup', p_direccion: null });
  });

  it.each([
    ['un live', { orden: { estado: 'pendiente_coordinacion', live: true }, compra: compra() }],
    ['una subasta ya pagada', { orden: { estado: 'coordinando', live: false }, compra: compra() }],
    ['pagos apagados', { pagosActivos: false }],
  ] as const)('%s: confirma sin otro pago ni comisión', async (_caso, extra) => {
    await abrir(sinElegir(extra as Cambios));
    await elegirHora();
    fireEvent.change(screen.getByLabelText('Tu dirección'), { target: { value: 'Calle 1' } });
    expect(texto()).not.toMatch(/QR|pagar Bs|Pago pendiente|Comisión/i);
    if (!('compra' in extra)) expect(texto()).not.toMatch(/guardada/);
    fireEvent.click(boton('Confirmar horario'));
    await waitFor(() => expect(enviadas()).toHaveLength(1));
    expect(push).not.toHaveBeenCalled();
  });

  it('sin horarios cargados lo explica, sin pedir datos', async () => {
    disponibles = { configurado: false, paga: 'comprador', retiro_en_persona: false, horarios: [] };
    await abrir(sinElegir());
    await screen.findByText(/Valeria todavía no cargó sus horarios/);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('un corte al buscar no se muestra como "sin horarios"', async () => {
    llamar.mockResolvedValue({ ok: false, codigo: null, mensaje: 'Revisá tu conexión.' });
    await abrir(sinElegir());
    await screen.findByText('Revisá tu conexión.');
    expect(texto()).not.toMatch(/todavía no cargó|No quedan horarios/);
    expect(boton('Reintentar')).toBeTruthy();
  });

  it('si el horario ya no está, muestra el motivo, vuelve a buscar y no va al QR', async () => {
    await abrir(sinElegir());
    await elegirHora();
    fireEvent.change(screen.getByLabelText('Tu dirección'), { target: { value: 'Calle 1' } });
    llamar.mockImplementation(async (f: string) => f === 'horarios_disponibles'
      ? { ok: true, data: disponibles }
      : { ok: false, codigo: 'HORARIO_NO_DISPONIBLE', mensaje: 'Ese horario ya no está disponible. Elegí otro.' });
    fireEvent.click(boton('Confirmar y pagar Bs 300'));
    await screen.findByText('Ese horario ya no está disponible. Elegí otro.');
    await waitFor(() => expect(llamar.mock.calls.filter(([f]) => f === 'horarios_disponibles')).toHaveLength(2));
    expect(push).not.toHaveBeenCalled();
  });
});

describe('antes de recibir', () => {
  it('falta pagar lleva a la orden donde se paga', async () => {
    await abrir(datos({ compra: null, orden: { estado: 'pago_pendiente', live: false } }));
    expect(titulo()).toBe('Falta pagar');
    expect(screen.getByRole('link', { name: 'Pagar Bs 300' }).getAttribute('href')).toBe('/mis-ordenes/s1');
    sinBoton(/me llegó/);
  });

  it('aprueba el costo que se ve; si cambió lo muestra y vuelve a pedir', async () => {
    await abrir(datos({ envio: { estado: 'por_aprobar', costo: 18 } }));
    expect(titulo()).toBe('Tu Yango cuesta Bs 18');
    expect(boton('Elegir otro horario')).toBeTruthy();
    llamar.mockResolvedValue({ ok: false, codigo: 'COSTO_DISTINTO', mensaje: 'El costo cambió.' });
    leer.mockResolvedValue(datos({ envio: { estado: 'por_aprobar', costo: 25 } }));
    fireEvent.click(boton('Aprobar envío'));
    await screen.findByText('El precio cambió. Revisalo antes de aprobar.');
    expect(titulo()).toBe('Tu Yango cuesta Bs 25');
    expect(screen.getByText('El costo cambió.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    expect(llamar.mock.calls).toEqual([['aprobar_envio', { p_envio_id: 'e1', p_costo: 18 }]]);
    llamar.mockResolvedValue({ ok: true, data: {} });
    fireEvent.click(boton('Aprobar envío'));
    await waitFor(() => expect(llamar).toHaveBeenLastCalledWith('aprobar_envio', { p_envio_id: 'e1', p_costo: 25 }));
  });

  it('“Elegir otro horario” usa cambiar_horario', async () => {
    await abrir(datos({ envio: { estado: 'por_aprobar', costo: 18 } }));
    fireEvent.click(boton('Elegir otro horario'));
    await elegirHora();
    fireEvent.click(boton('Confirmar horario nuevo'));
    await waitFor(() => expect(enviadas()).toEqual([['cambiar_horario', { p_orden_id: 'o1', p_horario: HORARIOS[0] }]]));
  });

  it.each([['comprador', true], ['vendedor', false]] as const)('en camino, paga %s', async (paga, lleva) => {
    await abrir(datos({ envio: { estado: 'pedido', paga, costo: paga === 'comprador' ? 18 : null }, coordinacion: { paga_envio: paga } }));
    expect(texto().includes('Tené Bs 18 para pagarle al repartidor.')).toBe(lleva);
    expect(boton('Ya me llegó')).toBeTruthy();
    sinBoton('Todavía no me llegó');
    sinBoton(/horario/);
  });

  it('retiro: la dirección exacta solo cuando la base la entrega', async () => {
    await abrir(datos({ coordinacion: { modalidad: 'pickup', direccion: null }, direccionRetiro: 'Av. San Martín 455' }));
    expect(texto()).toContain('Av. San Martín 455');
  });

  it('envío que no salió: elegir de nuevo', async () => {
    await abrir(datos({ coordinacion: { confirmado_comprador_en: null, confirmado_vendedor_en: null }, envio: { estado: 'no_salio', falto: 'comprador' } }));
    expect(titulo()).toBe('El envío no salió');
    fireEvent.click(boton('Elegir otro horario'));
    await elegirHora();
    expect(boton('Confirmar horario')).toBeTruthy();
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
