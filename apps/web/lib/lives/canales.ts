import 'server-only';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { registrarError } from './log';
import { getLiveVideoProvider } from './video';
import { LiveVideoError } from './video/types';

// La ruta dispone de 60 s y los comparte; una Server Action tiene a alguien esperando.
const PRESUPUESTO_LOTE_MS = 40_000;
const PRESUPUESTO_ACCION_MS = 10_000;
/** Parte del presupuesto reservada para marcar el canal que se cortó. */
const MARGEN_MARCA_MS = 2_000;

/** Deja de esperar la tarea pasados `ms`; no puede cancelarla. */
export async function conPlazo<T>(ms: number, tarea: PromiseLike<T>): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const vencido = new Promise<never>((_ok, rechazar) => {
    reloj = setTimeout(() => rechazar(new LiveVideoError('Se agotó el tiempo de espera.')), Math.max(0, ms));
  });
  try {
    return await Promise.race([tarea, vencido]);
  } finally {
    clearTimeout(reloj);
  }
}

/** ok=false: no se pudo ni revisar. pendientes: canales que fallaron y se pueden reintentar. */
export type ResultadoLimpieza = { ok: boolean; limpiados: number; pendientes: number };

/**
 * Detiene y elimina los canales de lives ya finalizados. Nunca lanza.
 * Responde en 40 s (10 s con liveId); lo que no alcanza queda para la próxima corrida.
 * La fila de live_canales es la marca de pendiente: se borra al eliminar el canal.
 * No autoriza a nadie: no exponer como Server Action.
 */
export async function limpiarCanalesFinalizados(
  { liveId, limite = 20 }: { liveId?: string; limite?: number } = {},
): Promise<ResultadoLimpieza> {
  const resultado: ResultadoLimpieza = { ok: false, limpiados: 0, pendientes: 0 };

  const fin = Date.now() + (liveId ? PRESUPUESTO_ACCION_MS : PRESUPUESTO_LOTE_MS) - MARGEN_MARCA_MS;
  const queda = () => fin - Date.now();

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
    const { data, error } = await conPlazo(
      queda(),
      consulta.order('limpieza_fallida_en', { ascending: true, nullsFirst: true }).limit(limite),
    );
    if (error) {
      registrarError('buscar canales pendientes', error);
      return resultado;
    }

    resultado.ok = true;
    for (const canal of data) {
      if (queda() <= 0) break;
      const limpiar = async () => {
        // Si detener falla, eliminar puede igual lograrlo.
        await provider.detenerStream(canal.channel_arn).catch((e: unknown) => registrarError('detener stream', e));
        // Cortado por el plazo: no abrir más pedidos después de haber respondido.
        if (queda() <= 0) throw new LiveVideoError('Se agotó el tiempo de espera.');
        await provider.eliminarCanal(canal.channel_arn);
        const borrado = await admin
          .from('live_canales')
          .delete()
          .eq('live_id', canal.live_id)
          .eq('channel_arn', canal.channel_arn);
        if (borrado.error) throw borrado.error;
      };
      try {
        await conPlazo(queda(), limpiar());
        resultado.limpiados += 1;
      } catch (e) {
        registrarError('limpiar canal', e);
        resultado.pendientes += 1;
        try {
          const marcado = await conPlazo(
            fin + MARGEN_MARCA_MS - Date.now(),
            admin
              .from('live_canales')
              .update({ limpieza_fallida_en: new Date().toISOString() })
              .eq('live_id', canal.live_id),
          );
          if (marcado.error) throw marcado.error;
        } catch (errorMarca) {
          registrarError('marcar limpieza fallida', errorMarca);
        }
      }
    }
  } catch (e) {
    registrarError('limpiar canales', e);
  }

  return resultado;
}
