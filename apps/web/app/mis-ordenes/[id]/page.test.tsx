import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({ orden: 'pago_pendiente', activos: false, qr: null as object | null, plazo: null as object | null }));
vi.mock('@/lib/subastas/queries-plazos', () => ({
  getOrdenesDeSubastas: async () => new Map(estado.plazo ? [['sub-1', estado.plazo]] : []),
}));
vi.mock('@/lib/recepcion/queries', () => ({ getCompraQr: async () => estado.qr }));
vi.mock('next/navigation', () => ({ redirect: (u: string) => { throw Error(u); }, notFound: () => { throw Error('404'); } }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'comp-1' } }) }));
vi.mock('@/lib/subastas/finalizar', () => ({ finalizarSubastaSiVencio: async () => {} }));
vi.mock('@/lib/pagos/queries', () => ({ pagosActivos: async () => estado.activos }));
vi.mock('@/components/pagos/pago-orden', () => ({ PagoOrden: ({ ordenId }: { ordenId: string }) => <p>pago de {ordenId}</p> }));
vi.mock('@/lib/subastas/queries', () => ({
  getOrdenPorSubasta: async () => ({ id: 'ord-1' }),
  yaCalificoOrden: async () => false,
  getOrdenDetalle: async () => ({
    subastaId: 'sub-1', estado: estado.orden, precioFinal: 350, finalizadaEn: '2026-12-26T10:00:00Z',
    producto: { titulo: 'Mesa', descripcion: 'd', fotos: [], condicion: 'buen_estado' },
    vendedor: { nombreCompleto: 'Valeria Rojas', tiendaSlug: null },
  }),
}));

import Pagina from './page';

afterEach(() => { cleanup(); estado.activos = false; estado.qr = null; estado.plazo = null; estado.orden = 'pago_pendiente'; });
const pagina = async () => render(await Pagina({ params: Promise.resolve({ id: 'sub-1' }) }));

describe('/mis-ordenes/[id]', () => {
  const enlace = () => screen.getByRole('link', { name: 'Ver mi entrega' }).getAttribute('href');

  it('pagada con QR, aun con los pagos apagados: lleva a la orden sin los textos viejos', async () => {
    estado.qr = { fase: 'camino', devuelta: false };
    await pagina();
    expect(enlace()).toBe('/ordenes/sub-1');
    expect(screen.getByText('Total pagado')).toBeTruthy();
    expect(screen.queryByText(/Yango|Siguiente paso|Progreso de la orden/)).toBeNull();
  });

  it('con los pagos apagados no ofrece ni promete un QR', async () => {
    const { container } = await pagina();
    expect(enlace()).toBe('/ordenes/sub-1');
    expect(container.textContent).not.toMatch(/QR|Pago pendiente|Próximamente|foto/);
    expect(screen.queryByText(/pago de ord-1/)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('con los pagos activos se paga en la misma página', async () => {
    estado.activos = true;
    await pagina();
    expect(screen.getByText('pago de ord-1')).toBeTruthy();
    expect(screen.getByText('Pago pendiente')).toBeTruthy();
    expect(screen.getByText('Después de pagar elegís cómo recibirlo.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Ver mi entrega' })).toBeNull();
  });

  it('sin pagar dice hasta cuándo', async () => {
    estado.activos = true;
    estado.plazo = { vencePagoEn: '2099-01-02T22:31:00Z', sinPago: false };
    await pagina();
    expect(screen.getByText('Pagá antes del viernes 2 a las 18:31. Si no, la compra se cancela.')).toBeTruthy();
  });

  it('cancelada por falta de pago: sin entrega ni promesa de pago', async () => {
    estado.activos = true;
    estado.orden = 'cancelada';
    estado.plazo = { vencePagoEn: '2026-12-27T10:00:00Z', sinPago: true };
    const { container } = await pagina();
    expect(screen.getByText('No se pagó en 24 horas.')).toBeTruthy();
    expect(screen.queryByText('La entrega')).toBeNull();
    expect(container.textContent).not.toMatch(/Pagá antes|Total pagado|Después de pagar/);
  });

  it('pago tardío: se canceló y se devuelve completo', async () => {
    estado.orden = 'cancelada';
    estado.plazo = { vencePagoEn: '2026-12-27T10:00:00Z', sinPago: true };
    estado.qr = { fase: 'devolucion', devuelta: false, resolucion: null, pago: { monto: 350, moneda: 'BOB' } };
    const { container } = await pagina();
    expect(screen.getByText('La compra se canceló y te devolvemos los Bs 350 completos.')).toBeTruthy();
    expect(container.textContent).not.toMatch(/Tu compra está pagada|Total pagado/);
  });
});
