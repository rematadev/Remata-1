import { consultar } from '@/lib/moderacion/acciones';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import type { TipoDenuncia } from './modelo';

export type MiDenuncia = { creado_en: string; revisada: boolean };
type Respuesta = { ok?: boolean; codigo?: string; denuncia?: MiDenuncia | null } | null;

const ERRORES: Record<string, string> = {
  NO_AUTORIZADO: 'Se cerró tu sesión. Ingresá de nuevo y volvé a esta pantalla: lo que escribiste sigue acá.',
  CUENTA_RESTRINGIDA: 'Tu cuenta no puede denunciar mientras no esté habilitada.',
  MOTIVO_INVALIDO: 'Elegí un motivo.',
  DETALLE_INVALIDO: 'Contanos qué pasó, en hasta 500 letras.',
  NO_ENCONTRADA: 'Ya no está disponible, así que no hace falta denunciarlo.',
  ES_PROPIA: 'Es tuyo: no se puede denunciar.',
  LIMITE: 'Ya mandaste muchas denuncias hoy. Probá mañana.',
};
const SIN_ENVIAR = 'No se envió. Revisá tu conexión y probá de nuevo. Lo que escribiste sigue acá.';

/** Quién está usando la página, o null si no ingresó. */
export async function quienSoy(): Promise<string | null> {
  const db = createBrowserSupabaseClient();
  if (!db) return null;
  const { data } = await db.auth.getSession();
  return data.session?.user.id ?? null;
}

/** Null también si no se pudo leer: al enviar, la base vuelve a comprobarlo. */
export async function miDenuncia(tipo: TipoDenuncia, id: string): Promise<MiDenuncia | null> {
  try {
    return ((await consultar('mi_denuncia', { p_tipo: tipo, p_objetivo_id: id })) as Respuesta)?.denuncia ?? null;
  } catch {
    return null;
  }
}

/** Repetir el mismo envío es seguro: la base guarda una por persona y por cosa. */
export async function enviarDenuncia(tipo: TipoDenuncia, id: string, motivo: string, detalle: string):
  Promise<{ ok: true } | { ok: false; ya?: boolean; ingresar?: boolean; error: string }> {
  try {
    const r = (await consultar('denunciar', { p_tipo: tipo, p_objetivo_id: id, p_motivo: motivo, p_detalle: detalle.trim() || null })) as Respuesta;
    if (r?.ok) return { ok: true };
    if (r?.codigo) return { ok: false, ya: r.codigo === 'YA_DENUNCIADA', ingresar: r.codigo === 'NO_AUTORIZADO', error: ERRORES[r.codigo] ?? SIN_ENVIAR };
  } catch {
    console.error('denuncias: el envío no se confirmó', { tipo });
  }
  return { ok: false, error: SIN_ENVIAR };
}
