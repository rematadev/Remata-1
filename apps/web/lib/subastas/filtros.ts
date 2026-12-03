import type { SubastaFeedItem } from './types';
import type { CondicionProducto } from '@/lib/supabase/types';

export type FiltrosSubasta = {
  categoria?: string;
  q?: string;
  condicion?: string;
  duracion?: string;
  precio?: string;
  calificacion?: string;
};

const CONDICIONES_NUEVO: CondicionProducto[] = ['nuevo_con_etiqueta', 'nuevo_sin_etiqueta'];
const CONDICIONES_USADO: CondicionProducto[] = ['como_nuevo', 'buen_estado', 'aceptable', 'para_reparar'];

function filtrarPorCondicion(subastas: SubastaFeedItem[], condicion: string): SubastaFeedItem[] {
  const condiciones = condicion === 'nuevo' ? CONDICIONES_NUEVO : CONDICIONES_USADO;
  return subastas.filter((s) => condiciones.includes(s.producto.condicion));
}

function filtrarPorDuracion(subastas: SubastaFeedItem[], duracion: string): SubastaFeedItem[] {
  const ahora = Date.now();
  const limites: Record<string, number> = {
    '1h': 60 * 60 * 1000,
    '6h': 6 * 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
    '3d': 3 * 24 * 60 * 60 * 1000,
  };

  const limite = limites[duracion];
  if (!limite) return subastas;

  return subastas.filter((s) => {
    const restante = new Date(s.finalizaEn).getTime() - ahora;
    return restante > 0 && restante <= limite;
  });
}

function filtrarPorPrecio(subastas: SubastaFeedItem[], precio: string): SubastaFeedItem[] {
  const rangos: Record<string, [number, number]> = {
    '0-50': [0, 50],
    '50-200': [50, 200],
    '200-500': [200, 500],
    '500-1000': [500, 1000],
    '1000+': [1000, Infinity],
  };

  const rango = rangos[precio];
  if (!rango) return subastas;

  const [min, max] = rango;
  return subastas.filter((s) => s.precioActual >= min && s.precioActual <= max);
}

function filtrarPorBusqueda(subastas: SubastaFeedItem[], termino: string): SubastaFeedItem[] {
  const q = termino.toLowerCase();
  return subastas.filter((s) => s.producto.titulo.toLowerCase().includes(q));
}

export function aplicarFiltros(subastas: SubastaFeedItem[], filtros: FiltrosSubasta): SubastaFeedItem[] {
  let resultado = subastas;

  if (filtros.categoria) {
    resultado = resultado.filter((s) => s.producto.categoriaId === filtros.categoria);
  }

  if (filtros.q) {
    resultado = filtrarPorBusqueda(resultado, filtros.q);
  }

  if (filtros.condicion) {
    resultado = filtrarPorCondicion(resultado, filtros.condicion);
  }

  if (filtros.duracion) {
    resultado = filtrarPorDuracion(resultado, filtros.duracion);
  }

  if (filtros.precio) {
    resultado = filtrarPorPrecio(resultado, filtros.precio);
  }

  // Calificación del vendedor se filtrará cuando tengamos el dato en SubastaFeedItem
  // Por ahora el filtro queda en la UI para que esté listo

  return resultado;
}
