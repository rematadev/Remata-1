import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({ usuario: 'comp-1' }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw Error('NEXT_NOT_FOUND'); },
  redirect: (url: string) => { throw Error(url); },
}));
vi.mock('@/lib/auth/queries/get-current-user', () => ({
  getCurrentUser: async () => ({ status: 'authenticated', user: { id: estado.usuario } }),
}));
vi.mock('@/lib/subastas/queries-ordenes-live', () => ({
  getOrdenLive: async (id: string, usuario: string) => ['comp-1', 'vend-1'].includes(usuario) ? {
    id, estado: 'pago_confirmado', monto: 650, comision: 45.5, moneda: 'BOB', creadaEn: '2026-12-20T12:00:00Z',
    producto: { titulo: 'Sillón azul', descripcion: 'd', condicion: 'buen_estado', foto: null },
    vendedor: { id: 'vend-1', nombreCompleto: 'Carlos Vera', tiendaSlug: null },
    comprador: { id: 'comp-1', nombreCompleto: 'María López' },
  } : null,
}));
vi.mock('@/components/envios/entrega-vendedor', () => ({
  EntregaVendedor: ({ ordenId, titulo }: { ordenId: string; titulo: string }) => <p>entrega de {ordenId}: {titulo}</p>,
}));
vi.mock('@/components/envios/entrega-comprador', () => ({
  EntregaComprador: (p: { ordenId: string; subastaId?: string; vendedor: string }) =>
    <p>compra {p.ordenId}, vende {p.vendedor}, subasta {p.subastaId ?? 'ninguna'}</p>,
}));

import OrdenLivePage from './page';

const pagina = async () => render(await OrdenLivePage({ params: Promise.resolve({ id: 'ord-live' }) }));

afterEach(() => { cleanup(); estado.usuario = 'comp-1'; });

describe('/ordenes/live/[id]', () => {
  it('quien compra ve su entrega, sin subasta donde pagar ni comisión', async () => {
    const { container } = await pagina();
    expect(screen.getByText('compra ord-live, vende Carlos Vera, subasta ninguna')).toBeTruthy();
    expect(screen.queryByText(/entrega de/)).toBeNull();
    expect(container.textContent).not.toMatch(/45,50/);
  });

  it('quien vende ve su pantalla de entrega, sin nada del comprador', async () => {
    estado.usuario = 'vend-1';
    await pagina();
    expect(screen.getByText('entrega de ord-live: Sillón azul')).toBeTruthy();
    expect(screen.queryByText(/compra ord-live/)).toBeNull();
  });

  it('un tercero recibe 404', async () => {
    estado.usuario = 'otro';
    await expect(pagina()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
