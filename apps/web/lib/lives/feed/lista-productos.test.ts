import { expect, it } from 'vitest';
import { crearLivesMock } from '@/lib/mocks/lives';
import { agruparProductosLive } from './lista-productos';

it('separa lo mostrado aunque todavía no tenga salida y ordena lo próximo sin mutar la entrada', () => {
  const live = crearLivesMock(1_000_000).lives[0]!;
  const productos = [
    ...live.productos.slice(0, 1),
    ...live.productos.slice(1, 3).map((p, i) => ({ ...p, orden: 5 - i })),
    ...live.productos.slice(3),
  ];
  const copia = structuredClone(productos);
  const grupos = agruparProductosLive({ productos, productoMostradoId: 'mesa' });
  expect(grupos.ahora?.id).toBe('mesa');
  expect(grupos.siguientes.map((p) => p.id)).toEqual(['guitarra-casa']);
  expect(grupos.yaPasaron.map((p) => p.id)).toEqual(['lampara', 'sillon', 'velador']);
  const sinActual = agruparProductosLive({ productos, productoMostradoId: null });
  expect(sinActual.ahora).toBeNull();
  expect(sinActual.siguientes.map((p) => p.id)).toEqual(['guitarra-casa', 'mesa']);
  expect(productos).toEqual(copia);
});

it('ordena los que ya salieron por salida más reciente y desempata por id', () => {
  const { productos } = crearLivesMock(1_000_000).lives[0]!;
  const anteriores = [productos[4]!, productos[3]!, productos[0]!].map((p) => ({
    ...p, salioEn: p.id === 'lampara' ? '2026-12-27T10:10:00Z' : '2026-12-27T10:15:00Z',
  }));
  expect(agruparProductosLive({ productos: anteriores, productoMostradoId: null }).yaPasaron.map((p) => p.id))
    .toEqual(['sillon', 'velador', 'lampara']);
  expect(anteriores.map((p) => p.id)).toEqual(['velador', 'lampara', 'sillon']);
});
