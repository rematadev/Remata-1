import { createServerSupabaseClient } from '@/lib/supabase/server';

/** Reservas de lives sin resolver ni vencer; null si no se pudieron leer. */
export async function contarReservasAbiertas(userId: string, rol: 'comprador' | 'vendedor'): Promise<number | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return 0;
  const { count, error } = await supabase
    .from('live_reservas')
    .select('id', { count: 'exact', head: true })
    .eq(rol === 'comprador' ? 'comprador_id' : 'vendedor_id', userId)
    .eq('estado', 'abierta')
    .gt('vence_en', new Date().toISOString());
  if (error) {
    console.error('No se pudieron contar las reservas de lives', { rol, codigo: error.code });
    return null;
  }
  return count ?? 0;
}
