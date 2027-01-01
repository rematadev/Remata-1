import { uuid } from '@/lib/lives/carga-rapida/foto';
import { conLimite } from '@/lib/lives/feed/con-limite';
import { consultar } from '@/lib/moderacion/acciones';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import type { Fallo } from '@/lib/evidencia/fuente';

export const BUCKET_APELACIONES = 'apelaciones';
const SIN_RESPUESTA = 'No se envió. Revisá tu conexión y probá de nuevo. Lo que escribiste sigue acá.';
const DE_LA_BASE = ['Llegaste al límite de fotos por hoy.', 'No podés subir esta foto.'];
// Una foto de 5 MB con poca señal tarda más que una consulta.
const LIMITE_FOTO_MS = 60_000;

export const fotosApelacion = {
  async subir(usuarioId: string, _grupo: string, jpg: Blob): Promise<{ ok: true; ruta: string } | Fallo> {
    const ruta = `${usuarioId}/${uuid()}.jpg`;
    try {
      const db = createBrowserSupabaseClient();
      if (!db) throw new Error('sin base de datos');
      const { error } = await conLimite(
        db.storage.from(BUCKET_APELACIONES).upload(ruta, jpg, { contentType: 'image/jpeg' }), LIMITE_FOTO_MS);
      if (!error) return { ok: true, ruta };
      return { ok: false, codigo: null, error: DE_LA_BASE.find((t) => error.message.includes(t)) ?? SIN_RESPUESTA };
    } catch {
      return { ok: false, codigo: null, error: SIN_RESPUESTA };
    }
  },
};

async function pedir(funcion: string, args: Record<string, unknown>, sinRespuesta: string): Promise<{ ok: true } | Fallo> {
  try {
    const r = (await consultar(funcion, args)) as { ok?: boolean; codigo?: string; error?: string } | null;
    if (r?.ok) return { ok: true };
    if (r?.codigo && r.error) return { ok: false, codigo: r.codigo, error: r.error };
  } catch {
    // Sin respuesta: pudo haber llegado.
  }
  // Sin los datos: traen lo que escribió la persona.
  console.error(`apelaciones: ${funcion} no se confirmó`);
  return { ok: false, codigo: null, error: sinRespuesta };
}

export const enviarApelacion = (decisionId: number, texto: string, fotos: string[], correo: string | null) =>
  pedir('enviar_apelacion', { p_decision_id: decisionId, p_texto: texto, p_fotos: fotos, p_correo: correo }, SIN_RESPUESTA);

export const responderApelacion = (id: string, habilitar: boolean, respuesta: string) =>
  pedir('responder_apelacion', { p_id: id, p_habilitar: habilitar, p_respuesta: respuesta },
    'No sabemos si llegó. Actualizamos la pantalla: revisala antes de volver a intentar.');
