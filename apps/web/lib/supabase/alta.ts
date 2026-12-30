import { cookies } from 'next/headers';
import { tokenTieneCodigoReciente, VENTANA_CODIGO_RECIENTE_SEGUNDOS } from '@/lib/auth/codigo-reciente';
import { fromBoliviaE164 } from '@/lib/validations/auth/phone';
import type { SupabasePublicClient } from './server';

const COOKIE_ALTA = 'remata-alta';
const opciones = { path: '/auth', httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production' };

export async function leerCookieAlta() {
  return (await cookies()).get(COOKIE_ALTA)?.value;
}

export async function guardarCookieAlta(token: string) {
  (await cookies()).set(COOKIE_ALTA, token, { ...opciones, maxAge: VENTANA_CODIGO_RECIENTE_SEGUNDOS });
}

export async function borrarCookieAlta() {
  (await cookies()).set(COOKIE_ALTA, '', { ...opciones, maxAge: 0 });
}

export async function validarTokenAlta(auth: SupabasePublicClient['auth'], token: string) {
  // Validar el mismo JWT del que leemos los claims. No aceptar un usuario o
  // una sesión embebidos en una cookie, ni renovar el token restringido.
  const { data: { user }, error } = await auth.getUser(token);
  const telefono = fromBoliviaE164(user?.phone);
  if (error || !user || !telefono || !user.phone_confirmed_at || !tokenTieneCodigoReciente(token)) return null;

  try {
    const claims: unknown = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    if (!claims || typeof claims !== 'object' || !('role' in claims) || claims.role !== 'remata_alta'
      || !('sub' in claims) || claims.sub !== user.id
      || !('session_id' in claims) || typeof claims.session_id !== 'string' || !claims.session_id) return null;
    return { user, telefono };
  } catch {
    return null;
  }
}
