import { conLimite } from '@/lib/lives/feed/con-limite';

type ClienteVerificadas = {
  rpc(funcion: string, args: { p_ids: string[] }): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** cuentas_verificadas solo mira los primeros 100 ids de cada llamada. */
const LOTE = 100;
export const LIMITE_VERIFICADAS_MS = 2000;

/**
 * Qué cuentas tienen la identidad comprobada. Ante cualquier falla o demora devuelve vacío:
 * la insignia nunca se muestra por defecto. No se cachea, para que una quita se note enseguida.
 */
export async function leerVerificadas(cliente: object, ids: string[]): Promise<Set<string>> {
  // La función todavía no está en los tipos generados.
  const base = cliente as ClienteVerificadas;
  const distintos = [...new Set(ids)];
  const lotes = Array.from({ length: Math.ceil(distintos.length / LOTE) }, (_, i) => distintos.slice(i * LOTE, (i + 1) * LOTE));
  try {
    const respuestas = await conLimite(
      Promise.all(lotes.map((p_ids) => base.rpc('cuentas_verificadas', { p_ids }))),
      LIMITE_VERIFICADAS_MS,
    );
    if (respuestas.some((r) => r.error)) throw new Error('cuentas_verificadas');
    return new Set(respuestas.flatMap((r) => (Array.isArray(r.data) ? (r.data as string[]) : [])));
  } catch {
    console.error('identidad: no se pudieron leer las cuentas verificadas');
    return new Set();
  }
}
