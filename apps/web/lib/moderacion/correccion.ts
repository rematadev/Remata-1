import 'server-only';
import { fechaBolivia } from '@/lib/fechas';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type Rpc = (funcion: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

/** «hoy a las 14:20» o «el 2 de enero», en hora de Bolivia. */
export function cuandoCorregida(iso: string, ahora = new Date()) {
  const dia = (f: string | Date) => fechaBolivia(f, { day: 'numeric', month: 'long' });
  return dia(iso) === dia(ahora) && ahora.getTime() - Date.parse(iso) < 86_400_000
    ? `hoy a las ${fechaBolivia(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`
    : `el ${dia(iso)}`;
}

/** Fecha de la última corrección y, para quien pujó, su aviso sin leer. Nunca lanza. */
export async function leerCorreccion(subastaId: string, usuarioId: string | null) {
  const nada = { corregida: null, aviso: null };
  try {
    const db = await createServerSupabaseClient();
    if (!db) return nada;
    const { data, error } = await (db.rpc.bind(db) as unknown as Rpc)('correccion_publica', { p_subasta_id: subastaId });
    if (error) console.error('subasta: no se pudo saber si Remata la corrigió');
    if (typeof data !== 'string') return nada;
    let aviso: string | null = null;
    if (usuarioId) {
      const { data: fila } = await db.from('avisos_postores').select('mensaje')
        .eq('usuario_id', usuarioId).eq('subasta_id', subastaId).is('leido_en', null).maybeSingle();
      const mensaje = (fila as { mensaje: string } | null)?.mensaje;
      if (mensaje?.startsWith('Remata corrigió') || mensaje?.startsWith('Remata quitó')) aviso = mensaje;
    }
    return { corregida: cuandoCorregida(data), aviso };
  } catch {
    console.error('subasta: no se pudo saber si Remata la corrigió');
    return nada;
  }
}
