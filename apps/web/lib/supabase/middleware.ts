import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import type { Database } from '@/lib/supabase/types';
import { hasSupabaseEnv, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/shared';

type MiddlewareAuthResult = {
  hasSession: boolean;
  /** Signed-in account whose usuarios row has no nombre_usuario yet (S4). */
  nombreUsuarioPendiente: boolean;
  response: NextResponse;
};

type RefreshAuthSessionOptions = {
  /** Look up usuarios.nombre_usuario (one query); only for protected routes. */
  revisarNombreUsuario?: boolean;
};

export async function refreshAuthSession(
  request: NextRequest,
  response: NextResponse,
  { revisarNombreUsuario = false }: RefreshAuthSessionOptions = {}
): Promise<MiddlewareAuthResult> {
  if (!hasSupabaseEnv() || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    // Sin Supabase → mock mode: simular sesión activa para que las pages
    // puedan renderizar con MOCK_CURRENT_USER sin ser bloqueadas
    return {
      hasSession: true,
      nombreUsuarioPendiente: false,
      response
    };
  }

  const supabase = createServerClient<Database, 'public'>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      get(name: string) {
        return request.cookies.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        request.cookies.set({ name, value, ...options });
        response.cookies.set({ name, value, ...options });
      },
      remove(name: string, options: CookieOptions) {
        request.cookies.set({ name, value: '', ...options });
        response.cookies.set({ name, value: '', ...options, maxAge: 0 });
      }
    }
  });

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user || !revisarNombreUsuario) {
    return {
      hasSession: Boolean(user),
      nombreUsuarioPendiente: false,
      response
    };
  }

  // No row (profile not completed yet) keeps today's behavior. A failed lookup
  // does not gate: the gate only routes the user, it does not protect data.
  const { data: perfil, error } = await supabase
    .schema('public')
    .from('usuarios')
    .select('nombre_usuario')
    .eq('id', user.id)
    .maybeSingle();

  return {
    hasSession: true,
    nombreUsuarioPendiente: !error && perfil !== null && perfil.nombre_usuario === null,
    response
  };
}
