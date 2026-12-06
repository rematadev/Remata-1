import type { SupabaseAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/lib/supabase/types';

type Funcion = Database['public']['Functions']['telefono_de_usuario'];

type TelefonoDeUsuarioRpc = (
  fn: 'telefono_de_usuario',
  args: Funcion['Args']
) => Promise<{ data: Funcion['Returns'] | null; error: { message: string } | null }>;

export type TelefonoDeUsuario = { ok: true; telefono: string | null } | { ok: false };

/**
 * Calls public.telefono_de_usuario (service_role only). telefono is the auth
 * phone in E.164 without "+", or null when the username does not exist.
 */
export async function consultarTelefonoDeUsuario(
  admin: SupabaseAdminClient,
  nombreUsuario: string
): Promise<TelefonoDeUsuario> {
  // bind: rpc is a class method that reads this.rest (same pattern as the other RPC callers).
  const rpc = admin.rpc.bind(admin) as unknown as TelefonoDeUsuarioRpc;
  const { data, error } = await rpc('telefono_de_usuario', { p_nombre_usuario: nombreUsuario });

  if (error) {
    return { ok: false };
  }

  return { ok: true, telefono: data ?? null };
}
