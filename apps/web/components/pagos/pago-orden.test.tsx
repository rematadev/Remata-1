import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pago, ProveedorPagos } from '@/lib/pagos/types';
import { PagoOrden } from './pago-orden';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => { cleanup(); refresh.mockClear(); });

function falso({ activos = true, plazo = 900_000 } = {}) {
  const lista: Pago[] = [];
  let n = 0;
  let avisar = () => {};
  const pagos: ProveedorPagos = {
    activos: vi.fn(async () => activos),
    crear: vi.fn(async () => {
      n += 1;
      const venceEn = new Date(Date.now() + (n === 1 ? plazo : 900_000)).toISOString();
      lista.unshift({ id: `p${n}`, reservaId: null, ordenId: 'o1', productoId: 'pr', monto: 350, moneda: 'BOB', proveedor: 'simulado', estado: 'pendiente', venceEn, pagadoEn: null });
      return { ok: true as const, cobro: { pagoId: `p${n}`, monto: 350, moneda: 'BOB', contenidoQr: `QR-${n}`, venceEn } };
    }),
    listar: vi.fn(async () => structuredClone(lista)),
    ordenDeReserva: async () => null,
    suscribir: (fn) => ((avisar = fn), () => {}),
    simulador: () => async (id) => {
      Object.assign(lista.find((p) => p.id === id)!, { estado: 'pagado', pagadoEn: new Date().toISOString() });
      avisar();
      return { ok: true as const };
    },
  };
  return { pagos, lista };
}

const montar = (pagos: ProveedorPagos, estado: 'pago_pendiente' | 'pago_confirmado' = 'pago_pendiente') =>
  render(<PagoOrden ordenId="o1" estado={estado} pagos={pagos} />);

describe('pago de la orden de una subasta', () => {
  it('con los pagos apagados no muestra nada ni pide un QR', async () => {
    const { pagos } = falso({ activos: false });
    const { container } = montar(pagos);
    await waitFor(() => expect(pagos.activos).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
    expect(pagos.crear).not.toHaveBeenCalled();
  });

  it('paga con el mismo QR, sin "Ya no lo quiero", y refresca la orden', async () => {
    const { pagos } = falso();
    montar(pagos);
    await screen.findByRole('img', { name: 'Código QR para pagar' });
    expect(screen.getByRole('heading', { name: 'Pagá tu compra' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ya no lo quiero' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Volver al live' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Simular el pago (prueba)' }));
    await screen.findByRole('heading', { name: '¡Es tuyo!' });
    expect(screen.getByText(/Tus Bs 350 quedan retenidos/)).toBeTruthy();
    // La entrega se elige después de pagar.
    expect(screen.getByText('Elegí cómo recibirlo')).toBeTruthy();
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it('si el QR vence no se pierde la compra: pide otro', async () => {
    const { pagos } = falso({ plazo: 300 });
    montar(pagos);
    await screen.findByRole('heading', { name: 'Se terminó el tiempo para pagar' }, { timeout: 3000 });
    expect(screen.getByText(/Tu compra sigue en pie/)).toBeTruthy();
    expect(screen.queryByText(/volvió a la venta/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pedir otro QR' }));
    await screen.findByRole('img', { name: 'Código QR para pagar' });
    expect(pagos.crear).toHaveBeenCalledTimes(2);
  });

  it('con un QR anterior vencido va directo al nuevo, sin anunciar que venció', async () => {
    const { pagos, lista } = falso();
    lista.push({ id: 'p0', reservaId: null, ordenId: 'o1', productoId: 'pr', monto: 350, moneda: 'BOB', proveedor: 'simulado', estado: 'vencido', venceEn: '2020-01-01T00:00:00Z', pagadoEn: null });
    let listo!: () => void;
    const original = pagos.crear;
    pagos.crear = vi.fn(async (origen) => {
      await new Promise<void>((ok) => (listo = ok));
      return original(origen);
    });
    montar(pagos);
    await waitFor(() => expect(pagos.crear).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Se terminó el tiempo para pagar' })).toBeNull();
    listo();
    await screen.findByRole('img', { name: 'Código QR para pagar' });
  });

  it('si la pantalla de recepción ya muestra la compra pagada, no repite "¡Es tuyo!"', async () => {
    const { pagos, lista } = falso();
    lista.push({ id: 'p0', reservaId: null, ordenId: 'o1', productoId: 'pr', monto: 350, moneda: 'BOB', proveedor: 'simulado', estado: 'pagado', venceEn: 'x', pagadoEn: '2026-12-26T13:14:00Z' });
    const { container } = render(<PagoOrden ordenId="o1" estado="pago_confirmado" pagos={pagos} conRecepcion />);
    await waitFor(() => expect(pagos.listar).toHaveBeenCalled());
    await waitFor(() => expect(container.innerHTML).toBe(''));
  });

  it('una orden ya pagada muestra el pago y no crea otro QR', async () => {
    const { pagos, lista } = falso();
    lista.push({ id: 'p0', reservaId: null, ordenId: 'o1', productoId: 'pr', monto: 350, moneda: 'BOB', proveedor: 'simulado', estado: 'pagado', venceEn: 'x', pagadoEn: '2026-12-26T13:14:00Z' });
    montar(pagos, 'pago_confirmado');
    await screen.findByRole('heading', { name: '¡Es tuyo!' });
    expect(pagos.crear).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('plazo vencido', () => {
  it('lo dice y no ofrece otro QR', async () => {
    const { pagos } = falso();
    pagos.crear = vi.fn(async () => ({ ok: false as const, codigo: 'PLAZO_VENCIDO', error: 'x' }));
    montar(pagos);
    await screen.findByRole('heading', { name: 'El plazo para pagar ya venció.' });
    expect(screen.queryByRole('button', { name: /QR|Intentar/ })).toBeNull();
    expect(screen.queryByText(/No pudimos/)).toBeNull();
  });
});
