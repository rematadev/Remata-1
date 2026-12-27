import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VentaLeida } from '@/lib/entrega/leer-vendedor';

const { leer, llamar } = vi.hoisted(() => ({ leer: vi.fn(), llamar: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/entrega/leer-vendedor', () => ({ leerVenta: leer }));
vi.mock('@/lib/entrega/rpc', () => ({ llamar }));
vi.mock('@/lib/evidencia/fuente', () => ({ evidenciaDelNavegador: () => null }));
vi.mock('@/lib/lives/feed/reloj', () => ({
  crearReloj: () => ({ ahora: () => Date.now(), ajustar: () => {} }),
  sincronizarConServidor: async () => {},
}));

import { EntregaVendedor } from './entrega-vendedor';

const enMinutos = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

function venta(cambios: Partial<VentaLeida> = {}): VentaLeida {
  return {
    orden: { estado: 'pago_confirmado', live: false }, pagosActivos: true,
    coordinacion: { forma: 'punto', horario: '2027-01-02T14:00:00Z', horario_fin: '2027-01-02T16:00:00Z', lugar: 'Plaza 24 de Septiembre' },
    entrega: null, reclamoAbierto: false, cobro: { estado: 'retenido' },
    comprador: 'Diego Suárez', monto: 300,
    cuentas: { comision: 30, neto: 270, pagado_en: '2026-12-28T13:12:00Z' },
    ...cambios,
  };
}

async function abrir(datos: VentaLeida) {
  leer.mockResolvedValue(datos);
  render(<EntregaVendedor ordenId="o1" usuarioId="u1" titulo="Lámpara de pie" />);
  await screen.findByRole('heading', { level: 1 });
}
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
const texto = () => document.body.textContent ?? '';
const boton = (name: string) => screen.getByRole('button', { name });
const enviadas = () => llamar.mock.calls.filter(([f]) => f !== 'contacto_orden');

beforeEach(() => {
  llamar.mockImplementation(async (f: string) => ({ ok: true, data: f === 'contacto_orden' ? { telefono: '59171234567' } : {} }));
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('EntregaVendedor', () => {
  it('muestra el día, la hora y el lugar elegidos, y el WhatsApp', async () => {
    await abrir(venta());
    expect(titulo()).toBe('Entrega elegida');
    expect(texto()).toContain('Sábado 2, de 10:00 a 12:00');
    expect(texto()).toContain('Plaza 24 de Septiembre');
    expect(await screen.findByRole('link', { name: 'Escribirle por WhatsApp' })).toBeTruthy();
    expect(screen.getByText('Diego también ve tu número.')).toBeTruthy();
  });

  it.each([
    ['coordinar', 'No quiere esperar: coordinen por WhatsApp'],
    [null, 'Diego todavía no eligió la entrega'],
  ] as const)('forma %s', async (forma, esperado) => {
    // Una coordinación vieja convertida conserva su horario: decide la forma.
    await abrir(venta({ coordinacion: { forma, horario: '2027-01-02T14:00:00Z', horario_fin: null, lugar: null } }));
    expect(titulo()).toBe(esperado);
    expect(texto()).not.toContain('Sábado 2');
  });

  it('“Ya lo entregué” pide una confirmación corta', async () => {
    await abrir(venta({ coordinacion: null }));
    fireEvent.click(boton('Ya lo entregué'));
    expect(screen.getByRole('dialog').textContent).toContain('Le vamos a preguntar si le llegó.');
    expect(enviadas()).toEqual([]);
    fireEvent.click(boton('Sí, lo entregué'));
    await vi.waitFor(() => expect(enviadas()).toEqual([['marcar_entregado', { p_orden_id: 'o1' }]]));
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('si la base rechaza la entrega muestra el motivo', async () => {
    llamar.mockImplementation(async (f: string) => f === 'marcar_entregado'
      ? { ok: false, codigo: 'ORDEN_CERRADA', mensaje: 'Esta venta ya se cerró.' } : { ok: true, data: { telefono: '59171234567' } });
    await abrir(venta());
    fireEvent.click(boton('Ya lo entregué'));
    fireEvent.click(boton('Sí, lo entregué'));
    expect(await screen.findByText('Esta venta ya se cerró.')).toBeTruthy();
  });

  it('sin pagar no ofrece escribir ni marcar', async () => {
    await abrir(venta({ cobro: null, cuentas: null, coordinacion: null, orden: { estado: 'pago_pendiente', live: false } }));
    expect(titulo()).toBe('Falta que Diego pague');
    expect(screen.queryByRole('button')).toBeNull();
    expect(llamar).not.toHaveBeenCalled();
  });

  it('entregado no promete la plata por tiempo ni ofrece escribir', async () => {
    const entrega = { registrada_en: enMinutos(-5), libera_en: enMinutos(1435) };
    await abrir(venta({ entrega, orden: { estado: 'entregado', live: false } }));
    expect(titulo()).toBe('Le preguntamos a Diego si le llegó');
    expect(texto()).toContain('Cuando diga que sí, se ordena tu pago.');
    expect(texto()).toContain('Si no responde en 24 horas, lo revisa Remata.');
    expect(texto()).toContain('Bs 270');
    expect(texto()).not.toContain('se libera');
    expect(llamar).not.toHaveBeenCalled();
  });
});

describe('plazo para pagar de quien compra', () => {
  const sinPagar = (orden: Partial<VentaLeida['orden']>, extra: Partial<VentaLeida> = {}) => venta({
    cobro: null, cuentas: null, coordinacion: null, orden: { estado: 'pago_pendiente', live: false, ...orden }, ...extra,
  });

  it('dice cuándo se cancela', async () => {
    await abrir(sinPagar({ vencePagoEn: '2099-01-02T22:31:00Z' }));
    expect(texto()).toContain('Si no paga antes del viernes 2 a las 18:31, la venta se cancela y podés volver a publicar.');
  });

  it('cancelada por falta de pago ofrece volver a publicar sin preguntar nada', async () => {
    await abrir(sinPagar({ estado: 'cancelada', sinPago: true }));
    expect(titulo()).toBe('Se canceló la venta');
    expect(texto()).toContain('Diego no pagó en 24 horas.');
    expect(boton('Volver a publicar')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ya republicada enlaza al borrador', async () => {
    await abrir(sinPagar({ estado: 'cancelada', sinPago: true }, { republicadoId: 'p9' }));
    expect(screen.getByRole('link', { name: 'Ver el producto sin publicar' }).getAttribute('href')).toBe('/publicar?producto=p9');
    expect(screen.queryByRole('button', { name: 'Volver a publicar' })).toBeNull();
  });
});
