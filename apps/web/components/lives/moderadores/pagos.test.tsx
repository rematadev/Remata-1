import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FuenteModeracion } from '@/lib/lives/moderadores/fuente';
import { PagosModerador } from './pagos';

const pago = {
  reserva_id: 'r1', live_producto_id: 'p1', titulo: 'Torta', foto: null, precio: 60, moneda: 'BOB',
  comprador_nombre: 'Ana P.', vendido: false, pago_reportado_en: null, vence_en: new Date(Date.now() + 600_000).toISOString(),
};

async function montar(pagos: unknown[]) {
  const fuente = { listaPagos: vi.fn(async () => ({ ok: true, pagos })), suscribir: () => () => {} } as unknown as FuenteModeracion;
  const alAtender = vi.fn();
  const vista = (pedido: string | null) => (
    <PagosModerador fuente={fuente} liveId="l1" vendedor="Valeria" pedido={pedido} alAtender={alAtender} permisoPerdido={nada} pagoAutomatico={nada} focoAlternativo={() => null} />
  );
  const { rerender } = render(vista(null));
  await act(async () => {});
  return { alAtender, pedir: (id: string | null) => act(async () => rerender(vista(id))) };
}
const nada = () => {};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('el aviso abre directo la ventana para marcar vendida esa reserva', async () => {
  const { alAtender, pedir } = await montar([{ ...pago, reserva_id: 'r0', titulo: 'Silla' }, pago]);
  expect(screen.queryByRole('dialog')).toBeNull();
  await pedir('r1');
  expect(screen.getByRole('dialog', { name: '¿Marcar como vendido?' })).toHaveTextContent('Vas a marcar Torta como vendido');
  expect(alAtender).toHaveBeenCalledOnce();
});

it('si la reserva ya se vendió o se cerró, lo dice y no abre nada', async () => {
  const { alAtender, pedir } = await montar([{ ...pago, vendido: true }]);
  await pedir('r1');
  await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(alAtender).toHaveBeenCalledOnce();
  expect(screen.getByText('No encontramos esa reserva abierta. Puede que ya se haya cerrado.')).toBeVisible();
});
