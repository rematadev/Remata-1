import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({ activos: false, qr: null as object | null }));
vi.mock('@/lib/recepcion/queries', () => ({ getCompraQr: async () => estado.qr }));
vi.mock('@/components/recepcion/recepcion', () => ({
  Recepcion: ({ ordenId, calificarHref }: { ordenId: string; calificarHref?: string }) => <p>recepción de {ordenId} {calificarHref}</p>,
}));
vi.mock('next/navigation', () => ({ redirect: (u: string) => { throw Error(u); }, notFound: () => { throw Error('404'); } }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'comp-1' } }) }));
vi.mock('@/lib/subastas/finalizar', () => ({ finalizarSubastaSiVencio: async () => {} }));
vi.mock('@/lib/pagos/queries', () => ({ pagosActivos: async () => estado.activos }));
vi.mock('@/components/pagos/pago-orden', () => ({ PagoOrden: ({ ordenId }: { ordenId: string }) => <p>pago de {ordenId}</p> }));
vi.mock('@/lib/subastas/queries', () => ({
  getOrdenPorSubasta: async () => ({ id: 'ord-1' }),
  yaCalificoOrden: async () => false,
  getOrdenDetalle: async () => ({
    subastaId: 'sub-1', estado: 'pago_pendiente', precioFinal: 350, finalizadaEn: '2026-12-26T10:00:00Z',
    producto: { titulo: 'Mesa', descripcion: 'd', fotos: [], condicion: 'buen_estado' },
    vendedor: { nombreCompleto: 'Valeria Rojas', tiendaSlug: null },
  }),
}));

import Pagina from './page';

afterEach(() => { cleanup(); estado.activos = false; estado.qr = null; });
const pagina = async () => render(await Pagina({ params: Promise.resolve({ id: 'sub-1' }) }));

describe('/mis-ordenes/[id]', () => {
  it('pagada con QR, aun con los pagos apagados: recepción sin los textos viejos', async () => {
    estado.qr = { fase: 'camino', devuelta: false };
    await pagina();
    expect(screen.getByText('recepción de ord-1 /ordenes/sub-1#calificar')).toBeTruthy();
    expect(screen.queryByText('Siguiente paso')).toBeNull();
    expect(screen.queryByText('Progreso de la orden')).toBeNull();
    expect(screen.queryByText(/Yango/)).toBeNull();
  });

  it('con los pagos apagados queda como antes', async () => {
    await pagina();
    expect(screen.getByRole('button', { name: 'Ver QR de pago' })).toBeTruthy();
    expect(screen.queryByText(/pago de ord-1/)).toBeNull();
  });

  it('con los pagos activos se paga en la misma orden', async () => {
    estado.activos = true;
    await pagina();
    expect(screen.getByText('pago de ord-1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ver QR de pago' })).toBeNull();
    expect(screen.queryByText('Próximamente')).toBeNull();
  });
});
