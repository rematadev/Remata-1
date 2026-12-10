import { describe, expect, it } from 'vitest';
import { esSubcategoriaDe } from '@/lib/categorias/catalogo';
import { MOCK_SUBASTAS, getMockSubastaDetalle } from './data';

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
