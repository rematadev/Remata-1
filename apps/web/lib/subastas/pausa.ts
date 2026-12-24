import type { EstadoSubasta } from '@/lib/supabase/types';

/** Subastas sin cerrar: las pausadas se siguen listando. */
export const ESTADOS_EN_JUEGO = ['activa', 'pausada'] as const satisfies readonly EstadoSubasta[];

export const ETIQUETA_PAUSA = 'En pausa';
export const EXPLICACION_PAUSA = 'Alguien lo reservó en un live. La subasta se reanuda si no lo paga.';

export function estaEnJuego(estado: EstadoSubasta): boolean {
  return (ESTADOS_EN_JUEGO as readonly EstadoSubasta[]).includes(estado);
}

export function pausadasAlFinal<T extends { estado: EstadoSubasta }>(lista: T[]): T[] {
  return [...lista].sort((a, b) => Number(a.estado === 'pausada') - Number(b.estado === 'pausada'));
}
