import { createServerSupabaseClient } from '@/lib/supabase/server';

export type PerfilModerado = {
  foto?: { motivo: string; hasta: string; en: string } | null;
  nombre?: { motivo: string; hasta: string; en: string; nombre_nuevo: string | null } | null;
  tienda?: { motivo: string; en: string; slug: string; por_revisar: boolean } | null;
};

export type CalificacionOculta = {
  orden_id: string; alcance: 'comentario' | 'toda'; puntaje: number; motivo: string;
};

// Sin sesión o si no se puede leer, no hay aviso y la página sigue.
async function leer<T>(fn: 'mi_perfil_moderado' | 'mis_calificaciones_ocultas'): Promise<T | null> {
  try {
    const db = await createServerSupabaseClient();
    if (!db) return null;
    // Estas funciones no están en los tipos generados.
    const { data, error } = await (db.rpc as unknown as (f: string) => PromiseLike<{ data: unknown; error: unknown }>).call(db, fn);
    return !error && (data as { ok?: boolean } | null)?.ok ? (data as T) : null;
  } catch {
    return null;
  }
}

export const leerPerfilModerado = () => leer<PerfilModerado>('mi_perfil_moderado');

export async function leerCalificacionOculta(ordenId: string): Promise<CalificacionOculta | null> {
  const data = await leer<{ calificaciones?: CalificacionOculta[] }>('mis_calificaciones_ocultas');
  return data?.calificaciones?.find((c) => c.orden_id === ordenId) ?? null;
}
