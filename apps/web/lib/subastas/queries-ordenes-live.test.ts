import { afterEach, describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: createClientMock }));

import { getOrdenLive, getOrdenesLive } from './queries-ordenes-live';
import {
  crearSupabaseFalso, FILA_ORDEN_LIVE, FILA_PRODUCTO, FILAS_PERFILES, type Fila,
} from './supabase-falso.test-helper';

const ordenSubasta: Fila = { ...FILA_ORDEN_LIVE, id: 'ord-sub', subasta_id: 'sub-1', live_reserva_id: null };

function usar(tablas: Record<string, Fila[]> = {}) {
  createClientMock.mockResolvedValue(crearSupabaseFalso({
    ordenes: [ordenSubasta, FILA_ORDEN_LIVE],
    productos: [FILA_PRODUCTO],
    perfiles_publicos: FILAS_PERFILES,
    tiendas: [{ usuario_id: 'vend-1', slug: 'carlos' }],
    ...tablas,
  }));
}

afterEach(() => createClientMock.mockReset());

describe('getOrdenesLive', () => {
  it.each([['comprador', 'comp-1'], ['vendedor', 'vend-1']] as const)('lista solo las órdenes de live del %s', async (rol, usuario) => {
    usar();
    const ordenes = await getOrdenesLive(usuario, rol);
    expect(ordenes).toEqual([expect.objectContaining({
      id: 'ord-live', monto: 650, comision: 45.5, estado: 'pendiente_coordinacion',
      producto: expect.objectContaining({ titulo: 'Sofá' }),
      vendedor: { id: 'vend-1', nombreCompleto: 'Carlos Vera', tiendaSlug: 'carlos' },
      comprador: { id: 'comp-1', nombreCompleto: 'María López' },
    })]);
  });

  it('no pierde la orden si el producto no se puede leer', async () => {
    usar({ productos: [] });
    expect((await getOrdenesLive('comp-1', 'comprador'))[0]?.producto.titulo).toBe('Producto');
  });

  it('no devuelve órdenes ajenas', async () => {
    usar();
    expect(await getOrdenesLive('otro', 'comprador')).toEqual([]);
  });
});

describe('getOrdenLive', () => {
  it.each(['comp-1', 'vend-1'])('la abre por id de orden para %s', async (usuario) => {
    usar();
    expect((await getOrdenLive('ord-live', usuario))?.id).toBe('ord-live');
  });

  it('devuelve null a un tercero', async () => {
    usar();
    expect(await getOrdenLive('ord-live', 'otro')).toBeNull();
  });

  it('no abre órdenes de subasta', async () => {
    usar();
    expect(await getOrdenLive('ord-sub', 'comp-1')).toBeNull();
  });

  it('en mock mode trae la orden de muestra solo a sus partes', async () => {
    createClientMock.mockResolvedValue(null);
    expect((await getOrdenLive('mock-orden-live-001', 'mock-vendedor-001'))?.comprador.id).toBe('mock-vendedor-001');
    expect(await getOrdenLive('mock-orden-live-001', 'otro')).toBeNull();
    expect((await getOrdenesLive('mock-vendedor-001', 'vendedor')).map((o) => o.id)).toEqual(['mock-orden-live-002']);
  });
});
