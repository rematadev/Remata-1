import type { AvisoRemata } from './leer';

/** La última decisión de Remata sobre cada subasta propia. */
export function decisionesSobreSubastas(avisos: AvisoRemata[]): Map<string, AvisoRemata> {
  return new Map(avisos.filter((a) => a.vigente && a.objetivo_tipo === 'subasta').map((a) => [a.objetivo_id, a]));
}

export const retirada = (aviso: AvisoRemata | undefined) =>
  aviso?.accion === 'subasta_ocultada' || aviso?.accion === 'subasta_cancelada';
