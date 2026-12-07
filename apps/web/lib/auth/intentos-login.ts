import type { SupabaseAdminClient } from '@/lib/supabase/admin';
import type { Database, Json } from '@/lib/supabase/types';

type Funciones = Database['public']['Functions'];
type FuncionIntentos = 'reservar_intento_login' | 'limpiar_intentos_login';

type IntentosLoginRpc = <Fn extends FuncionIntentos>(
  fn: Fn,
  args: Funciones[Fn]['Args']
) => Promise<{ data: Funciones[Fn]['Returns'] | null; error: { message: string } | null }>;

function rpcIntentos(admin: SupabaseAdminClient) {
  // bind: rpc is a class method that reads this.rest (same pattern as the other RPC callers).
  return admin.rpc.bind(admin) as unknown as IntentosLoginRpc;
}

function leerBloqueado(data: Json | null): boolean | null {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const bloqueado = data.bloqueado;
  return typeof bloqueado === 'boolean' ? bloqueado : null;
}

/**
 * S3 lockout (T2b): reserves this login attempt before the password is tried
 * (public.reservar_intento_login, service_role only). The database serializes
 * reservations per username, so parallel requests cannot exceed 5 attempts in
 * 15 minutes. The reservation counts as a failure until a successful login
 * clears it (limpiarIntentosLogin). Returns true when the username is blocked.
 * Fails open: if the RPC errors or answers something unexpected the login goes
 * on (and it is logged), so a database hiccup cannot lock everyone out; the
 * password check itself still applies.
 */
export async function reservarIntentoLogin(admin: SupabaseAdminClient, nombreUsuario: string) {
  const { data, error } = await rpcIntentos(admin)('reservar_intento_login', {
    p_nombre_usuario: nombreUsuario
  });

  if (error) {
    console.error('[reservarIntentoLogin] no se pudo reservar el intento; se permite el intento');
    return false;
  }

  const bloqueado = leerBloqueado(data);

  if (bloqueado === null) {
    console.error('[reservarIntentoLogin] respuesta inesperada; se permite el intento');
    return false;
  }

  return bloqueado;
}

/** Clears the username's attempts after a successful login. Errors are logged, not fatal. */
export async function limpiarIntentosLogin(admin: SupabaseAdminClient, nombreUsuario: string) {
  const { error } = await rpcIntentos(admin)('limpiar_intentos_login', {
    p_nombre_usuario: nombreUsuario
  });

  if (error) {
    console.error('[limpiarIntentosLogin] no se pudieron limpiar los intentos fallidos');
  }
}
