import type { SupabaseAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/lib/supabase/types';

type Funciones = Database['public']['Functions'];
type FuncionIntentos = 'login_bloqueado' | 'registrar_intento_fallido' | 'limpiar_intentos_login';

type IntentosLoginRpc = <Fn extends FuncionIntentos>(
  fn: Fn,
  args: Funciones[Fn]['Args']
) => Promise<{ data: Funciones[Fn]['Returns'] | null; error: { message: string } | null }>;

function rpcIntentos(admin: SupabaseAdminClient) {
  // bind: rpc is a class method that reads this.rest (same pattern as the other RPC callers).
  return admin.rpc.bind(admin) as unknown as IntentosLoginRpc;
}

/**
 * S3 lockout: true when the username has 5+ failures in the last 15 minutes
 * (public.login_bloqueado, service_role only). Fails open: if the RPC errors
 * the login goes on (and it is logged), so a database hiccup cannot lock
 * everyone out; the password check itself still applies.
 */
export async function loginBloqueado(admin: SupabaseAdminClient, nombreUsuario: string) {
  const { data, error } = await rpcIntentos(admin)('login_bloqueado', {
    p_nombre_usuario: nombreUsuario
  });

  if (error) {
    console.error('[loginBloqueado] no se pudo revisar el bloqueo; se permite el intento');
    return false;
  }

  return data !== null;
}

/** Records a failed login for the (normalized) username. Errors are logged, not fatal. */
export async function registrarIntentoFallido(admin: SupabaseAdminClient, nombreUsuario: string) {
  const { error } = await rpcIntentos(admin)('registrar_intento_fallido', {
    p_nombre_usuario: nombreUsuario
  });

  if (error) {
    console.error('[registrarIntentoFallido] no se pudo registrar el intento fallido');
  }
}

/** Clears the username's failures after a successful login. Errors are logged, not fatal. */
export async function limpiarIntentosLogin(admin: SupabaseAdminClient, nombreUsuario: string) {
  const { error } = await rpcIntentos(admin)('limpiar_intentos_login', {
    p_nombre_usuario: nombreUsuario
  });

  if (error) {
    console.error('[limpiarIntentosLogin] no se pudieron limpiar los intentos fallidos');
  }
}
