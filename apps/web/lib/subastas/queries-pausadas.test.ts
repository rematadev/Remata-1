import { afterEach, describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: createClientMock }));

import {
  getSubastaById, getSubastasActivas, getSubastasActivasPorVendedor, getSubastasCerrandoPronto,
  getSubastasDondePuje, getVendedorStats,
} from './queries';
import { aplicarFiltros } from './filtros';
import { crearSupabaseFalso, FILA_PRODUCTO, FILA_SUBASTA, FILAS_PERFILES } from './supabase-falso.test-helper';

const pausada = { ...FILA_SUBASTA, id: 'sub-pausada', estado: 'pausada' };
const terminada = { ...FILA_SUBASTA, id: 'sub-fin', estado: 'finalizada' };

function usar(subastas = [pausada, FILA_SUBASTA, terminada], producto = FILA_PRODUCTO) {
  createClientMock.mockResolvedValue(crearSupabaseFalso({
    subastas,
    productos: [producto],
    perfiles_publicos: FILAS_PERFILES,
    pujas: subastas.map((s) => ({ subasta_id: s.id, comprador_id: 'comp-1' })),
  }));
}

const ids = (lista: { id: string }[]) => lista.map((s) => s.id);

afterEach(() => createClientMock.mockReset());

describe('subastas en pausa en las listas', () => {
  it('el feed las muestra después de las activas', async () => {
    usar();
    expect(ids(await getSubastasActivas())).toEqual(['sub-1', 'sub-pausada']);
  });

  it('siguen en las listas del vendedor y del postor', async () => {
    usar();
    expect(ids(await getSubastasActivasPorVendedor('vend-1'))).toEqual(['sub-1', 'sub-pausada']);
    usar();
    expect(ids(await getSubastasDondePuje('comp-1'))).toEqual(['sub-1', 'sub-pausada']);
  });

  it('cuentan como activas en las estadísticas', async () => {
    usar();
    expect((await getVendedorStats('vend-1')).subastasActivas).toBe(2);
  });

  it('no aparecen como "cerrando pronto"', async () => {
    usar();
    expect(ids(await getSubastasCerrandoPronto())).toEqual(['sub-1']);
  });

  it('no entran en el filtro por tiempo restante', async () => {
    const pronto = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    usar([{ ...pausada, finaliza_en: pronto }, { ...FILA_SUBASTA, finaliza_en: pronto }]);
    expect(ids(aplicarFiltros(await getSubastasActivas(), { duracion: '1h' }))).toEqual(['sub-1']);
  });
});

describe('detalle de una subasta cancelada', () => {
  it('avisa que se vendió en un live cuando el producto quedó vendido', async () => {
    usar([{ ...FILA_SUBASTA, estado: 'cancelada' }], { ...FILA_PRODUCTO, estado: 'vendido' });
    expect((await getSubastaById('sub-1'))?.vendidaEnLive).toBe(true);
  });

  it('no lo afirma para otras cancelaciones', async () => {
    usar([{ ...FILA_SUBASTA, estado: 'cancelada' }], { ...FILA_PRODUCTO, estado: 'archivado' });
    expect((await getSubastaById('sub-1'))?.vendidaEnLive).toBe(false);
  });
});
