import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoordinacionEntregaPanel } from './coordinacion-entrega-panel';

vi.mock('@/lib/entrega/actions', () => ({ proponerEntrega: vi.fn(), confirmarEntrega: vi.fn() }));
vi.mock('@/components/pagos/pago-orden', () => ({ PagoOrden: ({ ordenId }: { ordenId: string }) => <p>pago de {ordenId}</p> }));
afterEach(cleanup);

const panel = (props: { subastaId?: string; esComprador: boolean }) =>
  render(<CoordinacionEntregaPanel ordenId="o1" usuarioId="yo" estado="pago_pendiente" coordinacion={null} {...props} />);

describe('pago desde la coordinación de entrega', () => {
  it('quien ganó una subasta paga ahí', () => {
    panel({ subastaId: 's1', esComprador: true });
    expect(screen.getByText('pago de o1')).toBeTruthy();
  });

  it('con la compra ya en la pantalla de recepción no repite el siguiente paso, y el pago sigue montado', () => {
    render(<CoordinacionEntregaPanel ordenId="o1" usuarioId="yo" estado="pago_confirmado" coordinacion={null} subastaId="s1" esComprador conRecepcion ocultarPaso />);
    expect(screen.queryByRole('heading', { name: 'Tu siguiente paso' })).toBeNull();
    expect(screen.getByText('pago de o1')).toBeTruthy();
  });

  it('quien vende no ve el pago, y la orden de un live tampoco lo pide', () => {
    panel({ subastaId: 's1', esComprador: false });
    panel({ esComprador: true });
    expect(screen.queryByText('pago de o1')).toBeNull();
  });
});
