import { cuando } from '@/components/admin/comun';

/** Lo que la propia persona sabe de su silencio: nunca quién lo puso. */
export type Silencio = { alcance: 'live' | 'todos'; hasta: string | null; motivo: string };

/** Sin `hasta` vale solo para ese live. */
export function leerSilencio(data: { hasta?: unknown; motivo?: unknown }): Silencio {
  const hasta = typeof data.hasta === 'string' ? data.hasta : null;
  return { alcance: hasta ? 'todos' : 'live', hasta, motivo: typeof data.motivo === 'string' ? data.motivo : '' };
}

export const sinEscribir = (hasta: string | null, ahora: number) =>
  hasta ? `No podés escribir hasta ${cuando(hasta, ahora)}` : 'No podés escribir en este live';

/** Para los chats que solo muestran un texto de error. */
export function errorSilencio(data: { hasta?: unknown; motivo?: unknown }, ahora = Date.now()) {
  const { hasta, motivo } = leerSilencio(data);
  return `${sinEscribir(hasta, ahora)}.${motivo ? ` Motivo: “${motivo}”` : ''}`;
}
