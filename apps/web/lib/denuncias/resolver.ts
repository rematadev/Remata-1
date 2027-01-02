import { consultar } from '@/lib/moderacion/acciones';
import type { TipoDenuncia } from './modelo';

export type Medida = 'ocultar' | 'cancelar' | 'cortar' | 'sacar_producto' | 'silenciar' | 'revisar_cuenta' | 'cerrar_cuenta';
export type Decision = {
  tipo: TipoDenuncia; id: string; medida: Medida | 'descartar'; texto: string;
  /** La última denuncia leída: descartar no toca las que llegaron después. */
  hasta: number; producto: string | null;
};

/** `codigo` null: no hubo respuesta. Repetir es seguro: si había llegado, responde YA_RESUELTA. */
export async function resolverDenuncias(d: Decision): Promise<{ ok: true } | { ok: false; codigo: string | null; error: string }> {
  try {
    const r = (await consultar('resolver_denuncias', {
      p_tipo: d.tipo, p_objetivo_id: d.id, p_medida: d.medida, p_texto: d.texto || null, p_hasta: d.hasta, p_live_producto_id: d.producto,
    })) as { ok?: boolean; codigo?: string; error?: string } | null;
    if (r?.ok) return { ok: true };
    if (r?.codigo && r.error) return { ok: false, codigo: r.codigo, error: r.error };
  } catch {
    // Sin respuesta.
  }
  // Sin los datos: traen lo que escribió la persona.
  console.error('denuncias: la decisión no se confirmó', { tipo: d.tipo, medida: d.medida });
  return { ok: false, codigo: null, error: 'No pudimos confirmar si se guardó. Lo que escribiste sigue acá: probá de nuevo cuando vuelva la conexión.' };
}
