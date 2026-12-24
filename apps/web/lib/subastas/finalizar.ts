import { createServerSupabaseClient } from '@/lib/supabase/server';

/** Respaldo de pg_cron: libera reservas de live vencidas, que reanudan su subasta. Nunca lanza. */
export async function vencerReservasLive(): Promise<void> {
  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return;

    const rpcCall = supabase.rpc.bind(supabase) as unknown as (
      fn: string,
    ) => Promise<{ error: { message: string } | null }>;

    const { error } = await rpcCall('vencer_reservas_live');
    if (error) console.error('vencer_reservas_live falló', { error: error.message });
  } catch (error) {
    console.error('vencer_reservas_live falló', { error });
  }
}

/**
 * Respaldo del cierre por pg_cron: al abrir una subasta u orden se intenta
 * cerrar esa subasta si ya venció. La RPC es idempotente.
 * Solo servidor. No-op en mock mode y nunca lanza: un fallo no debe romper la página.
 */
export async function finalizarSubastaSiVencio(subastaId: string): Promise<void> {
  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return;

    // Mismo cast que procesar_puja (actions.ts): los tipos manuales no infieren Args.
    // bind: rpc de supabase-js es un método que usa this.rest.
    const rpcCall = supabase.rpc.bind(supabase) as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;

    const { error } = await rpcCall('finalizar_subastas_vencidas', { p_subasta_id: subastaId });

    if (error) {
      console.error('finalizar_subastas_vencidas falló', { subastaId, error: error.message });
    }
  } catch (error) {
    console.error('finalizar_subastas_vencidas falló', { subastaId, error });
  }
}
