import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PagoOrden } from './pago-orden';

const AHORA_SERVIDOR = Date.now() - 3_600_000;
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({}) }));
vi.mock('@/lib/pagos/base', () => ({
  crearPagosBase: () => ({
    activos: async () => true,
    crear: async () => ({ ok: true, cobro: { pagoId: 'p1', monto: 1, moneda: 'BOB', contenidoQr: 'QR', venceEn: new Date(AHORA_SERVIDOR + 900_000).toISOString() } }),
    listar: async () => [],
    ordenDeReserva: async () => null,
    suscribir: () => () => {},
    simulador: () => null,
  }),
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('cuenta regresiva de la orden', () => {
  it('usa la hora del servidor aunque el reloj del celular esté adelantado', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ ahora: AHORA_SERVIDOR }) }));
    render(<PagoOrden ordenId="o1" estado="pago_pendiente" usuarioId="yo" />);
    await screen.findByRole('img', { name: 'Código QR para pagar' }, { timeout: 3000 });
    expect(screen.getByRole('timer').textContent).toMatch(/^1[45]:/);
  });
});
