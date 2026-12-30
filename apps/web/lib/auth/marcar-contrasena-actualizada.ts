import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { Database } from '@/lib/supabase/types';

type Funcion = Database['public']['Functions']['marcar_contrasena_actualizada'];

type MarcarContrasenaActualizadaRpc = (
  fn: 'marcar_contrasena_actualizada',
  args: Funcion['Args']
) => Promise<{ data: Funcion['Returns'] | null; error: { message: string } | null }>;

/**
 * Clears usuarios.debe_cambiar_contrasena for the signed-in user (the column
 * cannot be written by the client; only this SECURITY DEFINER function or
 * service_role change it). Call it after a successful password update. The one
 * exception is the sign-up of an account without username: it runs before the
 * password write, which closes that session and leaves nothing to retry with.
 */
export async function marcarContrasenaActualizada(userId: string) {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    console.error('[marcarContrasenaActualizada] sin cliente admin: el flag queda');
    return { ok: false };
  }
  // bind: rpc is a class method that reads this.rest (same pattern as the other RPC callers).
  const rpc = admin.rpc.bind(admin) as unknown as MarcarContrasenaActualizadaRpc;
  try {
    const { error } = await rpc('marcar_contrasena_actualizada', { p_usuario_id: userId });
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}
