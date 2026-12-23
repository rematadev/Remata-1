import 'server-only';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { registrarError } from './log';
import { getLiveVideoProvider } from './video';

/** ok=false: no se pudo ni revisar. pendientes: canales que fallaron y se pueden reintentar. */
export type ResultadoLimpieza = { ok: boolean; limpiados: number; pendientes: number };

/**
 * Detiene y elimina los canales de lives ya finalizados. Nunca lanza.
 * La fila de live_canales es la marca de pendiente: se borra al eliminar el canal.
 * No autoriza a nadie: no exponer como Server Action.
 */
export async function limpiarCanalesFinalizados(
  { liveId, limite = 20 }: { liveId?: string; limite?: number } = {},
): Promise<ResultadoLimpieza> {
  const resultado: ResultadoLimpieza = { ok: false, limpiados: 0, pendientes: 0 };

  try {
    const admin = createAdminSupabaseClient();
    if (!admin) return resultado;
    const provider = getLiveVideoProvider();

    let consulta = admin
      .from('live_canales')
      .select('live_id, channel_arn, lives!inner(estado)')
      .eq('lives.estado', 'finalizado');
    if (liveId) consulta = consulta.eq('live_id', liveId);
    // Los que ya fallaron van al final: así no bloquean a los demás.
    const { data, error } = await consulta
      .order('limpieza_fallida_en', { ascending: true, nullsFirst: true })
      .limit(limite);
    if (error) {
      registrarError('buscar canales pendientes', new Error(error.message));
      return resultado;
    }

    resultado.ok = true;
    for (const canal of data) {
      try {
        // Si detener falla, eliminar puede igual lograrlo.
        await provider.detenerStream(canal.channel_arn).catch((e: unknown) => registrarError('detener stream', e));
        await provider.eliminarCanal(canal.channel_arn);
        const borrado = await admin
          .from('live_canales')
          .delete()
          .eq('live_id', canal.live_id)
          .eq('channel_arn', canal.channel_arn);
        if (borrado.error) throw new Error(borrado.error.message);
        resultado.limpiados += 1;
      } catch (e) {
        registrarError('limpiar canal', e);
        resultado.pendientes += 1;
        const marcado = await admin
          .from('live_canales')
          .update({ limpieza_fallida_en: new Date().toISOString() })
          .eq('live_id', canal.live_id);
        if (marcado.error) registrarError('marcar limpieza fallida', new Error(marcado.error.message));
      }
    }
  } catch (e) {
    registrarError('limpiar canales', e);
  }

  return resultado;
}
