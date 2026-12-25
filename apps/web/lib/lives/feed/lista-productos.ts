import type { Live, ProductoLive } from './types';

export function agruparProductosLive({ productos, productoMostradoId }: Pick<Live, 'productos' | 'productoMostradoId'>) {
  let ahora: ProductoLive | null = null;
  const siguientes: ProductoLive[] = [];
  const yaPasaron: ProductoLive[] = [];
  for (const producto of productos) {
    if (producto.id === productoMostradoId) ahora = producto;
    else if (!producto.salioEn) siguientes.push(producto);
    else yaPasaron.push(producto);
  }
  siguientes.sort((a, b) => (a.orden ?? Infinity) - (b.orden ?? Infinity) || a.id.localeCompare(b.id));
  yaPasaron.sort((a, b) => Date.parse(b.salioEn ?? '') - Date.parse(a.salioEn ?? '') || a.id.localeCompare(b.id));
  return { ahora, siguientes, yaPasaron };
}
