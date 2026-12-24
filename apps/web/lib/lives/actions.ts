'use server';

import { z } from 'zod';
import { createAdminSupabaseClient, type SupabaseAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Database, Json } from '@/lib/supabase/types';
import type { FinalizarLiveResult, PrepararCanalResult } from './action-state';
import { conPlazo, limpiarCanalesFinalizados } from './canales';
import { CODIGO_DB, registrarError } from './log';
import { getLiveVideoProvider, type LiveVideoProvider } from './video';
import { LiveVideoError } from './video/types';

const NO_ENCONTRADO = 'Live no encontrado.';
const FINALIZADO = 'Este live ya finalizó.';
const SIN_SESION = 'Necesitás iniciar sesión.';
const ERROR_PREPARAR = 'No pudimos preparar la transmisión. Intentá de nuevo.';
const ERROR_FINALIZAR = 'No pudimos finalizar el live. Intentá de nuevo.';
const PLAZO_BORRAR_MS = 8_000;

type LiveRow = Database['public']['Tables']['lives']['Row'];

const liveIdSchema = z.string().uuid();

type FinalizarRpc = (
  fn: 'finalizar_live',
  args: Database['public']['Functions']['finalizar_live']['Args'],
) => PromiseLike<{ data: Json | null; error: { code?: string; message: string } | null }>;

async function sesion() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  return { supabase, userId: error ? null : (data.user?.id ?? null) };
}

async function leerCanal(admin: SupabaseAdminClient, liveId: string) {
  const { data, error } = await admin
    .from('live_canales')
    .select('channel_arn, ingest_endpoint, stream_key')
    .eq('live_id', liveId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Devuelve el canal del live, creándolo si hace falta. La PK de live_canales arbitra las carreras. */
async function asegurarCanal(admin: SupabaseAdminClient, provider: LiveVideoProvider, liveId: string) {
  const existente = await leerCanal(admin, liveId);
  if (existente) return { canal: existente, playbackUrl: null };

  const creado = await provider.crearCanal(liveId);
  const canal = {
    channel_arn: creado.channelArn,
    ingest_endpoint: creado.ingestEndpoint,
    stream_key: creado.streamKey,
  };
  const insertar = async () => (await admin.from('live_canales').insert({ live_id: liveId, ...canal })).error;
  const revisarAMano = () =>
    registrarError('revisar a mano en IVS', new LiveVideoError(`remata-live-${liveId}`));

  let error = await insertar();
  // Sin código de la base no se sabe si el insert llegó, o si llegará: repetirlo deja que la PK lo decida.
  const incierto = !!error && !CODIGO_DB.test(error.code ?? '');
  if (incierto) error = await insertar();
  if (!error) return { canal, playbackUrl: creado.playbackUrl };

  let ganador: Awaited<ReturnType<typeof leerCanal>> = null;
  if (error.code === '23505') {
    ganador = await leerCanal(admin, liveId).catch((e: unknown) => {
      registrarError('releer canal', e);
      revisarAMano();
      throw error;
    });
    if (ganador?.channel_arn === canal.channel_arn) return { canal, playbackUrl: creado.playbackUrl };
  } else if (incierto) {
    // El primer insert todavía puede confirmarse: el canal tiene que seguir existiendo.
    revisarAMano();
    throw error;
  }

  // Que falle el borrado no impide usar el canal guardado; sin fila propia, el log es el único rastro.
  await conPlazo(PLAZO_BORRAR_MS, provider.eliminarCanal(creado.channelArn)).catch((e: unknown) => {
    registrarError('eliminar canal duplicado', e);
    registrarError('borrar a mano en IVS', new LiveVideoError(`remata-live-${liveId} (el que no figura en live_canales)`));
  });
  if (!ganador) throw error;
  return { canal: ganador, playbackUrl: null };
}

/** Server Action: canal de video del live propio. La clave solo la recibe su vendedor. */
export async function prepararCanalLive(liveId: string): Promise<PrepararCanalResult> {
  if (!liveIdSchema.safeParse(liveId).success) return { ok: false, error: NO_ENCONTRADO };

  try {
    const actual = await sesion();
    const admin = createAdminSupabaseClient();
    if (!actual || !admin) return { ok: false, error: ERROR_PREPARAR };
    const { supabase, userId } = actual;
    if (!userId) return { ok: false, error: SIN_SESION };

    // Con el cliente del usuario: RLS oculta los lives a las cuentas restringidas.
    const leerLive = async () => {
      const { data, error } = await supabase
        .from('lives')
        .select('vendedor_id, estado, playback_url')
        .eq('id', liveId)
        .maybeSingle();
      if (error) throw error;
      // El cliente SSR no infiere las filas con los tipos manuales.
      const fila = data as Pick<LiveRow, 'vendedor_id' | 'estado' | 'playback_url'> | null;
      return fila?.vendedor_id === userId ? fila : null;
    };

    const live = await leerLive();
    if (!live) return { ok: false, error: NO_ENCONTRADO };
    if (live.estado === 'finalizado') return { ok: false, error: FINALIZADO };

    const provider = getLiveVideoProvider();
    const { canal, playbackUrl } = await asegurarCanal(admin, provider, liveId);

    if (!live.playback_url) {
      const url = playbackUrl ?? (await provider.obtenerPlaybackUrl(canal.channel_arn));
      const { error } = await admin.from('lives').update({ playback_url: url }).eq('id', liveId);
      if (error) throw error;
    }

    // El live pudo finalizar (o la cuenta restringirse) mientras se creaba el canal.
    const vigente = await leerLive();
    if (!vigente || vigente.estado === 'finalizado') {
      await limpiarCanalesFinalizados({ liveId });
      return { ok: false, error: FINALIZADO };
    }

    return { ok: true, ingestEndpoint: canal.ingest_endpoint, streamKey: canal.stream_key };
  } catch (e) {
    registrarError('preparar canal', e);
    return { ok: false, error: ERROR_PREPARAR };
  }
}

/** Server Action: finaliza el live propio y libera su canal. Repetirla reintenta la limpieza. */
export async function finalizarLive(liveId: string): Promise<FinalizarLiveResult> {
  if (!liveIdSchema.safeParse(liveId).success) return { ok: false, error: NO_ENCONTRADO };

  try {
    const actual = await sesion();
    if (!actual) return { ok: false, error: ERROR_FINALIZAR };
    if (!actual.userId) return { ok: false, error: SIN_SESION };

    const rpc = actual.supabase.rpc.bind(actual.supabase) as FinalizarRpc;
    const { data, error } = await rpc('finalizar_live', { p_live_id: liveId });
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      registrarError('finalizar_live', error);
      return { ok: false, error: ERROR_FINALIZAR };
    }
    // ESTADO_LIVE: ya estaba finalizado y es del usuario, así que falta solo limpiar.
    if (data.ok !== true && data.codigo !== 'ESTADO_LIVE') {
      return { ok: false, error: typeof data.error === 'string' ? data.error : ERROR_FINALIZAR };
    }

    const limpieza = await limpiarCanalesFinalizados({ liveId });
    return { ok: true, canalPendiente: !limpieza.ok || limpieza.pendientes > 0 };
  } catch (e) {
    registrarError('finalizar live', e);
    return { ok: false, error: ERROR_FINALIZAR };
  }
}
