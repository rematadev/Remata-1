import { describe, expect, it } from 'vitest';
import { esSubcategoriaDe } from '@/lib/categorias/catalogo';
import { MOCK_AVISOS, MOCK_ORDENES_LIVE, MOCK_SUBASTAS, getMockSubastaDetalle } from './data';

describe('mocks de subastas', () => {
  it('cada producto tiene una subcategoría real de su categoría', () => {
    expect(MOCK_SUBASTAS.length).toBeGreaterThan(0);
    for (const subasta of MOCK_SUBASTAS) {
      const { categoriaId, subcategoriaId } = subasta.producto;
      expect(esSubcategoriaDe(categoriaId, subcategoriaId), `${subasta.id}: ${categoriaId}/${subcategoriaId}`).toBe(true);
    }
  });

  it('el detalle conserva la subcategoría', () => {
    expect(getMockSubastaDetalle('mock-sub-001')?.producto.subcategoriaId).toBe('electronica-celulares');
  });
});

describe('mocks de ventas en lives', () => {
  it('incluyen una orden de live, una subasta en pausa y un aviso', () => {
    expect(MOCK_ORDENES_LIVE.length).toBeGreaterThan(0);
    expect(MOCK_SUBASTAS.some((s) => s.estado === 'pausada')).toBe(true);
    expect(getMockSubastaDetalle(MOCK_AVISOS[0]!.subastaId)?.vendidaEnLive).toBe(true);
  });
});
