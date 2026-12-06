import type { SupabasePublicClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/types';

type Funcion = Database['public']['Functions']['nombre_usuario_disponible'];

type NombreUsuarioDisponibleRpc = (
  fn: 'nombre_usuario_disponible',
  args: Funcion['Args']
) => Promise<{ data: Funcion['Returns'] | null; error: { message: string } | null }>;

/**
 * Calls public.nombre_usuario_disponible (anon-callable, boolean only).
 * Returns null when the check itself failed.
 */
export async function consultarNombreUsuarioDisponible(
  supabase: SupabasePublicClient,
  nombreUsuario: string
): Promise<boolean | null> {
  // bind: rpc is a class method that reads this.rest (same pattern as the other RPC callers).
  const rpc = supabase.rpc.bind(supabase) as unknown as NombreUsuarioDisponibleRpc;
  const { data, error } = await rpc('nombre_usuario_disponible', { p_nombre_usuario: nombreUsuario });

  if (error) {
    return null;
  }

  return Boolean(data);
}
