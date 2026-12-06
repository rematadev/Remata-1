import type { SupabasePublicClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/types';

type Funcion = Database['public']['Functions']['marcar_contrasena_actualizada'];

type MarcarContrasenaActualizadaRpc = (
  fn: 'marcar_contrasena_actualizada'
) => Promise<{ data: Funcion['Returns'] | null; error: { message: string } | null }>;

/**
 * Clears usuarios.debe_cambiar_contrasena for the signed-in user (the column
 * cannot be written by the client; only this SECURITY DEFINER function or
 * service_role change it). Call it only after a successful password update.
 */
export async function marcarContrasenaActualizada(supabase: SupabasePublicClient) {
  // bind: rpc is a class method that reads this.rest (same pattern as the other RPC callers).
  const rpc = supabase.rpc.bind(supabase) as unknown as MarcarContrasenaActualizadaRpc;
  const { error } = await rpc('marcar_contrasena_actualizada');

  return { ok: !error };
}
