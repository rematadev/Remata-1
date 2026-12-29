import { cookies } from 'next/headers';
import { createServerClient, isChunkLike } from '@supabase/ssr';
import { aprobarSesionLogin } from '@/lib/auth/aprobar-sesion-login';
import { VENTANA_CODIGO_RECIENTE_SEGUNDOS } from '@/lib/auth/codigo-reciente';
import { createPendingSupabaseClient } from './pending';
import type { SupabasePublicClient } from './server';
import { hasSupabaseEnv, SUPABASE_ANON_KEY, SUPABASE_URL } from './shared';
import { isCookieDeletion, type CookieWrite } from './session-cookies';
import type { Database } from './types';

// El OTP de recuperación no reemplaza la sesión de navegación. La cookie solo
// viaja a /auth y el servidor vuelve a exigir el OTP reciente antes del cambio.
const nombre = 'remata-recuperacion';
const opciones = { path: '/auth', httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production' };

export async function createRecoveryClient(): Promise<SupabasePublicClient | null> {
  if (!hasSupabaseEnv() || !SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  const jar = await cookies();
  return createServerClient<Database, 'public'>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookieOptions: { name: nombre },
    cookies: {
      getAll: () => jar.getAll().filter(c => isChunkLike(c.name, nombre)),
      setAll(batch: CookieWrite[]) {
        for (const c of batch) {
          if (!isChunkLike(c.name, nombre)) continue;
          jar.set(c.name, c.value, { ...opciones, maxAge: isCookieDeletion(c) ? 0 : VENTANA_CODIGO_RECIENTE_SEGUNDOS });
        }
      },
    },
  });
}

export async function publicarRecuperacion(client: SupabasePublicClient, usuario: string) {
  const jar = await cookies();
  try {
    const pendiente = await createPendingSupabaseClient();
    if (!pendiente || !(await aprobarSesionLogin(client, usuario))) return false;
    const { data: { session }, error } = await client.auth.getSession();
    if (error || !session) return false;
    const resultado = await pendiente.client.auth.setSession({
      access_token: session.access_token, refresh_token: session.refresh_token,
    });
    if (resultado.error || !resultado.data.session || resultado.data.user?.id !== usuario) return false;
    pendiente.commit(false);
    return true;
  } finally {
    for (const c of jar.getAll()) {
      if (isChunkLike(c.name, nombre)) jar.set(c.name, '', { ...opciones, maxAge: 0 });
    }
  }
}
