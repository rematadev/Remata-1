import 'server-only';
import { leerAvisos } from '@/lib/avisos-remata/leer';
import { esRetirada, textoRetirada } from '@/lib/subastas/avisos';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type Retirada = { titulo: string; estado: string | null; postor?: string; vendedor?: { accion: string; motivo: string } };

type Rpc = (funcion: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }>;

/**
 * Una subasta retirada no se puede leer. Quien vende se entera por sus avisos de Remata; quien pujó, por
 * el suyo; el equipo, por la lista de Publicaciones (`estado` solo llega para ellos).
 */
export async function leerRetirada(subastaId: string, usuarioId: string): Promise<Retirada | null> {
  try {
    const db = await createServerSupabaseClient();
    if (!db) return null;
    const propio = (await leerAvisos(db))?.find((a) => a.objetivo_id === subastaId && a.accion.startsWith('subasta_') && a.vigente);
    if (propio) {
      return {
        titulo: propio.titulo ?? 'Subasta', estado: null,
        vendedor: { accion: propio.accion, motivo: propio.motivo },
      };
    }
    const { data: aviso } = await db.from('avisos_postores').select('mensaje')
      .eq('usuario_id', usuarioId).eq('subasta_id', subastaId).maybeSingle();
    const mensaje = (aviso as { mensaje: string } | null)?.mensaje ?? '';
    const { data } = await (db.rpc.bind(db) as unknown as Rpc)('publicaciones_admin', { p_busqueda: subastaId });
    const fila = (data as { publicaciones?: { subasta_id: string; titulo: string; estado: string }[] } | null)
      ?.publicaciones?.find((p) => p.subasta_id === subastaId);
    const retirada = fila && ['oculta', 'frenada', 'cancelada'].includes(fila.estado);
    const postor = esRetirada(mensaje) ? textoRetirada(mensaje) : undefined;
    if (!postor && !retirada) return null;
    return {
      titulo: fila?.titulo ?? /"(.*)"/.exec(mensaje)?.[1] ?? 'Subasta',
      ...(postor && { postor }),
      estado: retirada ? fila.estado : null,
    };
  } catch {
    console.error('subasta: no se pudo saber si Remata la retiró');
    return null;
  }
}
