import type { SupabaseAdminClient } from '@/lib/supabase/admin';
import type { Database, Json } from '@/lib/supabase/types';

type Funciones = Database['public']['Functions'];
type FuncionIntentos = 'reservar_intento_login' | 'limpiar_intentos_login' | 'liberar_intento_login';

type IntentosLoginRpc = <Fn extends FuncionIntentos>(
  fn: Fn,
  args: Funciones[Fn]['Args']
) => Promise<{ data: Funciones[Fn]['Returns'] | null; error: { message: string } | null }>;

/** Result of reservarIntentoLogin. `id` is null when the reservation failed open. */
export type ReservaIntentoLogin = { bloqueado: boolean; id: number | null };

const SIN_RESERVA: ReservaIntentoLogin = { bloqueado: false, id: null };

function rpcIntentos(admin: SupabaseAdminClient) {
  // bind: rpc is a class method that reads this.rest (same pattern as the other RPC callers).
  return admin.rpc.bind(admin) as unknown as IntentosLoginRpc;
}

function leerReserva(data: Json | null): ReservaIntentoLogin | null {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const bloqueado = data.bloqueado;
  if (typeof bloqueado !== 'boolean') {
    return null;
  }

  const id = data.id;
  return { bloqueado, id: typeof id === 'number' && Number.isSafeInteger(id) ? id : null };
}

/**
 * S3 lockout (T2b): reserves this login attempt before the password is tried
 * (public.reservar_intento_login, service_role only). The database serializes
 * reservations per username, so parallel requests cannot exceed 5 attempts in
 * 15 minutes. The reservation counts as a failure until a successful login
 * clears it (limpiarIntentosLogin) or this request releases it
 * (liberarIntentoLogin with the returned id). Fails open: if the RPC errors or
 * answers something unexpected the login goes on with `id: null` (and it is
 * logged), so a database hiccup cannot lock everyone out; the password check
 * itself still applies.
 */
export async function reservarIntentoLogin(
  admin: SupabaseAdminClient,
  nombreUsuario: string
): Promise<ReservaIntentoLogin> {
  const { data, error } = await rpcIntentos(admin)('reservar_intento_login', {
    p_nombre_usuario: nombreUsuario
  });

  if (error) {
    console.error('[reservarIntentoLogin] no se pudo reservar el intento; se permite el intento');
    return SIN_RESERVA;
  }

  const reserva = leerReserva(data);

  if (reserva === null) {
    console.error('[reservarIntentoLogin] respuesta inesperada; se permite el intento');
    return SIN_RESERVA;
  }

  if (!reserva.bloqueado && reserva.id === null) {
    console.error('[reservarIntentoLogin] reserva sin id; no se podrá liberar');
  }

  return reserva;
}

/**
 * S3 (T2c): releases only this request's reservation (by id) when the attempt
 * must not count: correct password with an unconfirmed phone, or a temporary
 * failure. Other attempts of the same username (concurrent failures) stay.
 * Errors are logged, never thrown.
 */
export async function liberarIntentoLogin(admin: SupabaseAdminClient, id: number) {
  const { error } = await rpcIntentos(admin)('liberar_intento_login', { p_id: id });

  if (error) {
    console.error('[liberarIntentoLogin] no se pudo liberar el intento reservado');
  }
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
