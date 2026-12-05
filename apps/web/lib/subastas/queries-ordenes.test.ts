import { afterEach, describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: createClientMock,
}));

import { getOrdenDetalle, getOrdenPorSubasta } from './queries';
import { MOCK_COMPRADOR_ID } from '@/lib/mocks/data';

type Fila = Record<string, unknown>;
type Consulta = { tabla: string; filtros: [string, unknown][] };

/** Cliente falso: cada tabla responde con la primera fila que cumple todos los eq(). */
function crearClienteFalso(tablas: Record<string, Fila[]>) {
  const consultas: Consulta[] = [];
  const from = vi.fn((tabla: string) => {
    const consulta: Consulta = { tabla, filtros: [] };
    consultas.push(consulta);
    const resolver = () => {
      const fila = (tablas[tabla] ?? []).find((f) => consulta.filtros.every(([c, v]) => f[c] === v)) ?? null;
      return Promise.resolve({ data: fila, error: null });
    };
    const builder = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        consulta.filtros.push([col, val]);
        return builder;
      },
      single: resolver,
      maybeSingle: resolver,
    };
    return builder;
  });
  return { cliente: { from }, consultas };
}

const ordenFila: Fila = {
  id: 'ord-1',
  subasta_id: 'sub-1',
  producto_id: 'prod-1',
  vendedor_id: 'vend-1',
  comprador_id: 'comp-1',
  monto: 2100,
  comision: 147,
  moneda: 'BOB',
  estado: 'coordinando',
  created_at: '',
  updated_at: '',
};

const tablasCompletas: Record<string, Fila[]> = {
  ordenes: [ordenFila],
  subastas: [{
    id: 'sub-1', producto_id: 'prod-1', vendedor_id: 'vend-1', estado: 'finalizada', precio_actual: 2100,
    moneda: 'BOB', ganador_id: 'comp-1', finaliza_en: '2026-12-05T09:00:00Z', finalizada_real_en: null,
  }],
  productos: [{ id: 'prod-1', titulo: 'Switch', descripcion: 'd', condicion: 'como_nuevo', fotos: [] }],
  perfiles_publicos: [
    { id: 'vend-1', nombre_completo: 'Carlos' },
    { id: 'comp-1', nombre_completo: 'María' },
  ],
  tiendas: [{ usuario_id: 'vend-1', slug: 'carlos' }],
};

afterEach(() => {
  createClientMock.mockReset();
});

describe('getOrdenPorSubasta', () => {
  it('busca la orden por subasta_id y devuelve estado y comisión guardados', async () => {
    const { cliente, consultas } = crearClienteFalso({ ordenes: [ordenFila] });
    createClientMock.mockResolvedValue(cliente);

    const orden = await getOrdenPorSubasta('sub-1');

    expect(consultas[0]).toEqual({ tabla: 'ordenes', filtros: [['subasta_id', 'sub-1']] });
    expect(orden).toEqual({
      id: 'ord-1', subastaId: 'sub-1', estado: 'coordinando', monto: 2100, comision: 147, moneda: 'BOB',
    });
  });

  it('devuelve null si la subasta no tiene orden', async () => {
    const { cliente } = crearClienteFalso({ ordenes: [] });
    createClientMock.mockResolvedValue(cliente);

    await expect(getOrdenPorSubasta('sub-x')).resolves.toBeNull();
  });

  it('en mock mode deriva la orden de la subasta finalizada', async () => {
    createClientMock.mockResolvedValue(null);

    await expect(getOrdenPorSubasta('mock-sub-013')).resolves.toEqual({
      id: null, subastaId: 'mock-sub-013', estado: 'pendiente_coordinacion', monto: 2100, comision: 147, moneda: 'BOB',
    });
    await expect(getOrdenPorSubasta('mock-sub-001')).resolves.toBeNull();
  });
});

describe('getOrdenDetalle', () => {
  it('usa la orden guardada (estado real) buscada por subasta_id', async () => {
    const { cliente, consultas } = crearClienteFalso(tablasCompletas);
    createClientMock.mockResolvedValue(cliente);

    const detalle = await getOrdenDetalle('sub-1', 'comp-1');

    expect(consultas[0]).toEqual({ tabla: 'ordenes', filtros: [['subasta_id', 'sub-1']] });
    expect(detalle?.estado).toBe('coordinando');
    expect(detalle?.precioFinal).toBe(2100);
    expect(detalle?.comision).toBe(147);
    expect(detalle?.vendedor).toEqual({ id: 'vend-1', nombreCompleto: 'Carlos', tiendaSlug: 'carlos' });
    expect(detalle?.comprador).toEqual({ id: 'comp-1', nombreCompleto: 'María' });
  });

  it('devuelve null si no existe la orden aunque la subasta esté finalizada', async () => {
    const { cliente } = crearClienteFalso({ ...tablasCompletas, ordenes: [] });
    createClientMock.mockResolvedValue(cliente);

    await expect(getOrdenDetalle('sub-1', 'comp-1')).resolves.toBeNull();
  });

  it('devuelve null si el usuario no es el comprador de la orden', async () => {
    const { cliente } = crearClienteFalso(tablasCompletas);
    createClientMock.mockResolvedValue(cliente);

    await expect(getOrdenDetalle('sub-1', 'vend-1')).resolves.toBeNull();
  });

  it('en mock mode mantiene el fallback', async () => {
    createClientMock.mockResolvedValue(null);

    const detalle = await getOrdenDetalle('mock-sub-013', MOCK_COMPRADOR_ID);
    expect(detalle?.estado).toBe('pendiente_coordinacion');
    expect(detalle?.comision).toBe(147);
  });
});
