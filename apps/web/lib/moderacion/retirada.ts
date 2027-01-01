import 'server-only';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type Retirada = { titulo: string; cancelada: boolean; estado: string | null };

type Rpc = (funcion: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }>;

/**
 * Una subasta retirada no se puede leer. Quien pujó se entera por su aviso; el equipo, por la lista de
 * Publicaciones (`estado` solo llega para ellos).
 */
export async function leerRetirada(subastaId: string, usuarioId: string): Promise<Retirada | null> {
  try {
    const db = await createServerSupabaseClient();
    if (!db) return null;
    const { data: aviso } = await db.from('avisos_postores').select('mensaje')
      .eq('usuario_id', usuarioId).eq('subasta_id', subastaId).maybeSingle();
    const mensaje = (aviso as { mensaje: string } | null)?.mensaje ?? '';
    const cancelada = mensaje.startsWith('Remata canceló');
    const { data } = await (db.rpc.bind(db) as unknown as Rpc)('publicaciones_admin', { p_busqueda: subastaId });
    const fila = (data as { publicaciones?: { subasta_id: string; titulo: string; estado: string }[] } | null)
      ?.publicaciones?.find((p) => p.subasta_id === subastaId);
    const retirada = fila && ['oculta', 'frenada', 'cancelada'].includes(fila.estado);
    if (!cancelada && !retirada) return null;
    return {
      titulo: fila?.titulo ?? /"(.*)"/.exec(mensaje)?.[1] ?? 'Subasta',
      cancelada,
      estado: retirada ? fila.estado : null,
    };
  } catch {
    console.error('subasta: no se pudo saber si Remata la retiró');
    return null;
  }
}
