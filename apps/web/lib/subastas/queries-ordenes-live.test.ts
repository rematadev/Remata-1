import { afterEach, describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: createClientMock }));

import { getOrdenLive, getOrdenesLive } from './queries-ordenes-live';
import {
  crearSupabaseFalso, FILA_ORDEN_LIVE, FILA_PRODUCTO, FILAS_PERFILES, type Fila,
} from './supabase-falso.test-helper';

const ordenSubasta: Fila = { ...FILA_ORDEN_LIVE, id: 'ord-sub', subasta_id: 'sub-1', live_reserva_id: null };

function usar(tablas: Record<string, Fila[]> = {}, fallan: string[] = []) {
  createClientMock.mockResolvedValue(crearSupabaseFalso({
    ordenes: [ordenSubasta, FILA_ORDEN_LIVE],
    productos: [FILA_PRODUCTO],
    perfiles_publicos: FILAS_PERFILES,
    tiendas: [{ usuario_id: 'vend-1', slug: 'carlos' }],
    ...tablas,
  }, undefined, fallan));
}

afterEach(() => {
  createClientMock.mockReset();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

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
    expect((await getOrdenesLive('comp-1', 'comprador'))?.[0]?.producto.titulo).toBe('Producto');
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
    expect((await getOrdenesLive('mock-vendedor-001', 'vendedor'))?.map((o) => o.id)).toEqual(['mock-orden-live-002']);
  });
});

describe('lecturas que fallan', () => {
  it('la lista devuelve null, no una lista vacía', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    usar({}, ['ordenes']);
    expect(await getOrdenesLive('comp-1', 'comprador')).toBeNull();
  });

  it('una orden no se da por inexistente y no se muestra el mensaje de la base', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    usar({}, ['ordenes']);
    await expect(getOrdenLive('ord-live', 'comp-1')).rejects.toThrow(/^No pudimos cargar la orden\.$/);
  });

  it('un id que no es un uuid sigue siendo "no encontrada"', async () => {
    const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: async () => ({ data: null, error: { code: '22P02' } }) };
    createClientMock.mockResolvedValue({ from: () => consulta });
    expect(await getOrdenLive('abc', 'comp-1')).toBeNull();
  });
});

describe('sin variables de Supabase', () => {
  it('en producción no inventa órdenes', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    createClientMock.mockResolvedValue(null);
    expect(await getOrdenesLive('mock-vendedor-001', 'vendedor')).toBeNull();
    await expect(getOrdenLive('mock-orden-live-001', 'mock-vendedor-001')).rejects.toThrow('No pudimos cargar la orden.');
  });

  it('con mock mode explícito sí las muestra, también en producción', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'true');
    createClientMock.mockResolvedValue(null);
    expect(await getOrdenesLive('mock-vendedor-001', 'vendedor')).toHaveLength(1);
  });
});
