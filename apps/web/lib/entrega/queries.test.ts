import { afterEach, describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: createClientMock,
}));

import { getCoordinacionEntrega } from './queries';

function crearClienteFalso(fila: Record<string, unknown> | null) {
  const filtros: [string, unknown][] = [];
  const tablas: string[] = [];
  const builder = {
    select: () => builder,
    eq: (col: string, val: unknown) => {
      filtros.push([col, val]);
      return builder;
    },
    maybeSingle: () => Promise.resolve({ data: fila, error: null }),
  };
  return {
    cliente: {
      from: (tabla: string) => {
        tablas.push(tabla);
        return builder;
      },
    },
    filtros,
    tablas,
  };
}

afterEach(() => {
  createClientMock.mockReset();
});

describe('getCoordinacionEntrega', () => {
  it('en mock mode no hay coordinación', async () => {
    createClientMock.mockResolvedValue(null);
    await expect(getCoordinacionEntrega('ord-1')).resolves.toBeNull();
  });

  it('sin id de orden no consulta nada', async () => {
    const { cliente, tablas } = crearClienteFalso(null);
    createClientMock.mockResolvedValue(cliente);
    await expect(getCoordinacionEntrega(null)).resolves.toBeNull();
    expect(tablas).toEqual([]);
  });

  it('lee la fila por orden_id y la mapea', async () => {
    const { cliente, filtros, tablas } = crearClienteFalso({
      id: 'coord-1',
      orden_id: 'ord-1',
      modalidad: 'delivery',
      direccion: 'Av. Banzer 123',
      horario: '2026-12-06T15:00:00+00:00',
      propuesto_por: 'comp-1',
      confirmado_comprador_en: '2026-12-05T12:00:00+00:00',
      confirmado_vendedor_en: null,
      revision: 2,
      created_at: '',
      updated_at: '',
    });
    createClientMock.mockResolvedValue(cliente);

    await expect(getCoordinacionEntrega('ord-1')).resolves.toEqual({
      ordenId: 'ord-1',
      modalidad: 'delivery',
      direccion: 'Av. Banzer 123',
      horario: '2026-12-06T15:00:00+00:00',
      propuestoPor: 'comp-1',
      confirmadoCompradorEn: '2026-12-05T12:00:00+00:00',
      confirmadoVendedorEn: null,
      revision: 2,
    });
    expect(tablas).toEqual(['coordinacion_entrega']);
    expect(filtros).toEqual([['orden_id', 'ord-1']]);
  });

  it('sin fila devuelve null', async () => {
    const { cliente } = crearClienteFalso(null);
    createClientMock.mockResolvedValue(cliente);
    await expect(getCoordinacionEntrega('ord-1')).resolves.toBeNull();
  });
});
