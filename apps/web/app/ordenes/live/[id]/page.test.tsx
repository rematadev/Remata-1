import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({ usuario: 'comp-1', coordinacion: null as object | null, orden: 'pendiente_coordinacion', qr: null as object | null }));
vi.mock('@/lib/recepcion/queries', () => ({ getCompraQr: async () => estado.qr }));
vi.mock('@/components/recepcion/recepcion', () => ({ Recepcion: ({ ordenId }: { ordenId: string }) => <p>recepción de {ordenId}</p> }));

vi.mock('next/navigation', () => ({
  notFound: () => { throw Error('NEXT_NOT_FOUND'); },
  redirect: (url: string) => { throw Error(url); },
}));
vi.mock('@/lib/auth/queries/get-current-user', () => ({
  getCurrentUser: async () => ({ status: 'authenticated', user: { id: estado.usuario } }),
}));
vi.mock('@/lib/entrega/queries', () => ({ getCoordinacionEntrega: async () => estado.coordinacion }));
vi.mock('@/lib/entrega/actions', () => ({ proponerEntrega: vi.fn(), confirmarEntrega: vi.fn() }));
vi.mock('@/lib/subastas/queries-ordenes-live', () => ({
  getOrdenLive: async (id: string, usuario: string) => ['comp-1', 'vend-1'].includes(usuario) ? {
    id, estado: estado.orden, monto: 650, comision: 45.5, moneda: 'BOB', creadaEn: '2026-12-20T12:00:00Z',
    producto: { titulo: 'Sillón azul', descripcion: 'd', condicion: 'buen_estado', foto: null },
    vendedor: { id: 'vend-1', nombreCompleto: 'Carlos Vera', tiendaSlug: null },
    comprador: { id: 'comp-1', nombreCompleto: 'María López' },
  } : null,
}));

import OrdenLivePage from './page';

const pagina = async () => render(await OrdenLivePage({ params: Promise.resolve({ id: 'ord-live' }) }));

afterEach(() => {
  cleanup();
  Object.assign(estado, { usuario: 'comp-1', coordinacion: null, orden: 'pendiente_coordinacion', qr: null });
});

describe('/ordenes/live/[id]', () => {
  it('el comprador ve producto, precio pagado y coordina sin que se le pida pagar', async () => {
    const { container } = await pagina();
    expect(screen.getByRole('heading', { level: 1, name: 'Sillón azul' })).toBeTruthy();
    expect(screen.getByText('Pagada en un live')).toBeTruthy();
    expect(screen.getAllByText('Bs 650').length).toBeGreaterThan(0);
    expect(screen.getByText('Carlos Vera')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar propuesta' })).toBeTruthy();
    expect(container.textContent).not.toMatch(/QR|banco|bancari|Pagá con|Pago pendiente|contra entrega|Bs 45,50/);
  });

  it('el vendedor ve comprador y comisión', async () => {
    estado.usuario = 'vend-1';
    await pagina();
    expect(screen.getByText('María López')).toBeTruthy();
    expect(screen.getByText('- Bs 45,50')).toBeTruthy();
    expect(screen.getByText('Bs 604,50')).toBeTruthy();
  });

  it('con el horario confirmado no anuncia un pago', async () => {
    estado.orden = 'pago_confirmado';
    estado.coordinacion = {
      ordenId: 'ord-live', modalidad: 'pickup', direccion: null, horario: '2026-12-30T15:00:00Z', propuestoPor: 'comp-1',
      confirmadoCompradorEn: 'x', confirmadoVendedorEn: 'x', revision: 1,
    };
    const { container } = await pagina();
    expect(screen.getByText(/Ya está pagada: solo falta la entrega/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/siguiente paso es el pago/);
  });

  it('sin pago con QR no hay pantalla de recepción ni enlace a cobros', async () => {
    await pagina();
    expect(screen.queryByText(/recepción de/)).toBeNull();
    estado.usuario = 'vend-1';
    await pagina();
    expect(screen.queryByRole('link', { name: 'Ver mis cobros' })).toBeNull();
  });

  it('pagada con QR: el comprador recibe y sigue coordinando', async () => {
    estado.qr = { fase: 'camino', devuelta: false };
    await pagina();
    expect(screen.getByText('recepción de ord-live')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar propuesta' })).toBeTruthy();
  });

  it.each([
    ['revision', false, 'Pago frenado'],
    ['devolucion', false, 'Devolución en camino'],
    ['devolucion', true, 'Devuelta'],
  ])('con %s (%s) la insignia dice %s y no queda el siguiente paso viejo', async (fase, devuelta, etiqueta) => {
    estado.qr = { fase, devuelta };
    estado.orden = fase === 'devolucion' ? 'cancelada' : 'pago_confirmado';
    await pagina();
    expect(screen.getByText(etiqueta)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Tu siguiente paso' })).toBeNull();
  });

  it('el vendedor no ve la pantalla del comprador, sí sus cobros', async () => {
    estado.usuario = 'vend-1';
    estado.qr = { fase: 'camino', devuelta: false };
    await pagina();
    expect(screen.queryByText(/recepción de/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Ver mis cobros' }).getAttribute('href')).toBe('/perfil/cobros#orden-ord-live');
  });

  it('un tercero recibe 404', async () => {
    estado.usuario = 'otro';
    await expect(pagina()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
