import type { Live, ProductoLive, Reserva } from '@/lib/lives/feed/types';

export type EstadoItem =
  | 'proximamente' | 'mio' | 'vendido' | 'otro' | 'terminado' | 'no_disponible' | 'propio' | 'ocupado' | 'venta';

export const subastaCerrada = (item: ProductoLive, ahora: number) =>
  Boolean(item.noDisponible || (item.subastaCierraEn && Date.parse(item.subastaCierraEn) <= ahora));

export function estadoItem(
  live: Live,
  item: ProductoLive,
  { userId, reservas, ocupados, bloqueados, ahora }: {
    userId: string | null; reservas: Reserva[]; ocupados: string[]; bloqueados: string[]; ahora: number;
  },
): { tipo: EstadoItem; reserva?: Reserva } {
  const propias = reservas.filter((r) => r.liveProductoId === item.id);
  const abierta = propias.find((r) => r.estado === 'abierta');
  if (abierta) return { tipo: 'mio', reserva: abierta };
  if (!item.salioEn) return { tipo: 'proximamente' };
  if (item.estado === 'vendido') return { tipo: 'vendido', reserva: propias.find((r) => r.estado === 'pagada') };
  if (item.estado === 'reservado') return { tipo: 'otro' };
  if (live.estado !== 'en_vivo') return { tipo: 'terminado' };
  if (subastaCerrada(item, ahora) || bloqueados.includes(item.id) || propias.some((r) => !r.puedeVolver && (r.estado === 'vencida' || r.estado === 'liberada'))) {
    return { tipo: 'no_disponible' };
  }
  if (userId === live.vendedorId) return { tipo: 'propio' };
  return { tipo: ocupados.includes(item.id) ? 'ocupado' : 'venta' };
}
