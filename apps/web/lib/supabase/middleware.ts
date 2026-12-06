import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import type { Database } from '@/lib/supabase/types';
import { hasSupabaseEnv, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/shared';

type MiddlewareAuthResult = {
  hasSession: boolean;
  /** Signed-in account whose usuarios row has no nombre_usuario yet (S4). */
  nombreUsuarioPendiente: boolean;
  /** Signed-in account whose usuarios row lacks nombre, apellido or email (S7). */
  datosCuentaPendientes: boolean;
  /** Signed in with a password that fails the current rule (usuarios.debe_cambiar_contrasena). */
  debeCambiarContrasena: boolean;
  response: NextResponse;
};

type RefreshAuthSessionOptions = {
  /** Look up nombre_usuario, nombre, apellido, email and debe_cambiar_contrasena (one query); only for protected routes. */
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
      datosCuentaPendientes: false,
      debeCambiarContrasena: false,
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
      datosCuentaPendientes: false,
      debeCambiarContrasena: false,
      response
    };
  }

  // No row (profile not completed yet) keeps today's behavior. A failed lookup
  // does not gate: the gate only routes the user, it does not protect data.
  const { data: perfil, error } = await supabase
    .schema('public')
    .from('usuarios')
    .select('nombre_usuario, nombre, apellido, email, debe_cambiar_contrasena')
    .eq('id', user.id)
    .maybeSingle();
  const conPerfil = !error && perfil !== null;

  return {
    hasSession: true,
    nombreUsuarioPendiente: conPerfil && perfil.nombre_usuario === null,
    datosCuentaPendientes: conPerfil && (!perfil.nombre || !perfil.apellido || !perfil.email),
    debeCambiarContrasena: conPerfil && perfil.debe_cambiar_contrasena === true,
    response
  };
}
