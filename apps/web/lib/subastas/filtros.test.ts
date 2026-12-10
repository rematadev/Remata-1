import { describe, expect, it } from 'vitest';
import { aplicarFiltros } from './filtros';
import type { SubastaFeedItem } from './types';

function item(id: string, titulo: string, categoriaId: string, subcategoriaId: string): SubastaFeedItem {
  return {
    id,
    estado: 'activa',
    precioActual: 100,
    incrementoMinimo: 10,
    moneda: 'BOB',
    totalPujas: 0,
    iniciaEn: '2026-12-01T00:00:00Z',
    finalizaEn: '2099-01-01T00:00:00Z',
    producto: { id: `p-${id}`, titulo, condicion: 'buen_estado', fotos: [], categoriaId, subcategoriaId },
    vendedor: { id: 'v-1', nombreCompleto: 'Carlos', tiendaSlug: null },
  };
}

const IPHONE = item('1', 'iPhone 15 Pro', 'electronica', 'electronica-celulares');
const DRON = item('2', 'DJI Mini 3', 'electronica', 'electronica-camaras-drones');
const PS5 = item('3', 'PS5 Slim', 'electronica', 'electronica-consolas');
const SOFA = item('4', 'Sofá esquinero', 'hogar', 'hogar-muebles');
const FUNDA = item('5', 'Funda para Celulares Samsung', 'electronica', 'electronica-accesorios-celulares');
const TODAS = [IPHONE, DRON, PS5, SOFA, FUNDA];

const ids = (lista: SubastaFeedItem[]) => lista.map((s) => s.id);

describe('aplicarFiltros — categoría y subcategoría', () => {
  it('solo categoría filtra igual que antes', () => {
    expect(ids(aplicarFiltros(TODAS, { categoria: 'electronica' }))).toEqual(['1', '2', '3', '5']);
    expect(ids(aplicarFiltros(TODAS, { categoria: 'hogar' }))).toEqual(['4']);
  });

  it('categoría + subcategoría de esa categoría acota', () => {
    expect(ids(aplicarFiltros(TODAS, { categoria: 'electronica', subcategoria: 'electronica-consolas' }))).toEqual(['3']);
  });

  it('subcategoría que no pertenece a la categoría se ignora', () => {
    expect(ids(aplicarFiltros(TODAS, { categoria: 'electronica', subcategoria: 'hogar-muebles' }))).toEqual(['1', '2', '3', '5']);
    expect(ids(aplicarFiltros(TODAS, { categoria: 'electronica', subcategoria: 'no-existe' }))).toEqual(['1', '2', '3', '5']);
  });

  it('subcategoría sin categoría se ignora', () => {
    expect(ids(aplicarFiltros(TODAS, { subcategoria: 'electronica-consolas' }))).toEqual(ids(TODAS));
  });
});

describe('aplicarFiltros — búsqueda q', () => {
  it('encuentra por nombre de subcategoría (celulares → iPhone)', () => {
    expect(ids(aplicarFiltros(TODAS, { q: 'celulares' }))).toEqual(['1', '5']);
  });

  it('nombre de subcategoría sin importar tildes ni mayúsculas', () => {
    expect(ids(aplicarFiltros(TODAS, { q: 'camaras' }))).toEqual(['2']);
    expect(ids(aplicarFiltros(TODAS, { q: 'CÁMARAS' }))).toEqual(['2']);
    expect(ids(aplicarFiltros(TODAS, { q: 'Cámaras y drones' }))).toEqual(['2']);
  });

  it('búsqueda por título sigue igual', () => {
    expect(ids(aplicarFiltros(TODAS, { q: 'ps5' }))).toEqual(['3']);
    expect(ids(aplicarFiltros(TODAS, { q: 'Sofá' }))).toEqual(['4']);
    expect(ids(aplicarFiltros(TODAS, { q: 'xbox' }))).toEqual([]);
  });

  it('la subcategoría "Otros" no hace coincidir la búsqueda por nombre', () => {
    const VARIOS = item('6', 'Caja de cosas', 'hogar', 'hogar-otros');
    const OTROS_EN_TITULO = item('7', 'Lote de otros adornos', 'hogar', 'hogar-otros');
    expect(ids(aplicarFiltros([...TODAS, VARIOS, OTROS_EN_TITULO], { q: 'otros' }))).toEqual(['7']);
  });

  it('no coincide por subcategoría si la consulta solo contiene una tilde', () => {
    const literal = item('8', 'Título con tilde aislada ́', 'hogar', 'hogar-otros');
    expect(ids(aplicarFiltros([...TODAS, literal], { q: '́' }))).toEqual(['8']);
  });

  it('q vacío no filtra', () => {
    expect(ids(aplicarFiltros(TODAS, { q: '' }))).toEqual(ids(TODAS));
  });

  it('q se combina con categoría y subcategoría', () => {
    expect(ids(aplicarFiltros(TODAS, { categoria: 'electronica', subcategoria: 'electronica-celulares', q: 'celulares' }))).toEqual(['1']);
  });
});
