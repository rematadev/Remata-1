import { describe, expect, it } from 'vitest';
import {
  CATEGORIAS,
  CATEGORIA_IDS,
  SUBCATEGORIA_IDS,
  esSubcategoriaDe,
  getSubcategoria,
  getSubcategorias,
} from './catalogo';

describe('catálogo de categorías', () => {
  it('tiene las 10 categorías del seed en orden', () => {
    expect(CATEGORIA_IDS).toEqual([
      'electronica', 'vehiculos', 'hogar', 'ropa', 'deportes',
      'herramientas', 'juguetes', 'libros', 'mascotas', 'otros',
    ]);
    expect(CATEGORIAS.map((c) => c.orden)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(CATEGORIAS[0]).toMatchObject({ nombre: 'Electrónica', icono: '📱' });
  });

  it('tiene 63 subcategorías con ids únicos', () => {
    expect(SUBCATEGORIA_IDS).toHaveLength(63);
    expect(new Set(SUBCATEGORIA_IDS).size).toBe(63);
    expect(new Set([...CATEGORIA_IDS, ...SUBCATEGORIA_IDS]).size).toBe(73);
  });

  it('cada subcategoría usa <categoria>-<slug>, orden consecutivo y "Otros" al final', () => {
    for (const categoria of CATEGORIAS) {
      const subs = categoria.subcategorias;
      for (const [indice, sub] of subs.entries()) {
        expect(sub.id).toMatch(new RegExp(`^${categoria.id}-[a-z0-9]+(-[a-z0-9]+)*$`));
        expect(sub.orden).toBe(indice + 1);
      }
      expect(subs[subs.length - 1]).toMatchObject({ id: `${categoria.id}-otros`, nombre: 'Otros' });
    }
  });

  it('getSubcategorias devuelve las de la categoría o vacío', () => {
    expect(getSubcategorias('electronica').map((s) => s.id)[0]).toBe('electronica-celulares');
    expect(getSubcategorias('electronica')).toHaveLength(10);
    expect(getSubcategorias('otros')).toHaveLength(4);
    expect(getSubcategorias('no-existe')).toEqual([]);
  });

  it('getSubcategoria busca por id e incluye la categoría padre', () => {
    expect(getSubcategoria('electronica-camaras-drones')).toEqual({
      id: 'electronica-camaras-drones',
      nombre: 'Cámaras y drones',
      orden: 8,
      categoriaId: 'electronica',
    });
    expect(getSubcategoria('electronica')).toBeUndefined();
    expect(getSubcategoria('no-existe')).toBeUndefined();
  });

  it('esSubcategoriaDe valida el par categoría/subcategoría', () => {
    expect(esSubcategoriaDe('electronica', 'electronica-celulares')).toBe(true);
    expect(esSubcategoriaDe('otros', 'otros-otros')).toBe(true);
    expect(esSubcategoriaDe('hogar', 'electronica-celulares')).toBe(false);
    expect(esSubcategoriaDe('electronica', 'hogar-otros')).toBe(false);
    expect(esSubcategoriaDe('electronica', 'no-existe')).toBe(false);
    expect(esSubcategoriaDe('no-existe', 'electronica-celulares')).toBe(false);
  });
});
