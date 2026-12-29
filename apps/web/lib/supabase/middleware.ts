import { authorizedFetch, rolDelToken } from './authorized-fetch';
import { createServerClient } from '@supabase/ssr';
import { sessionCookieAdapter, sessionCookieMatcher } from '@/lib/supabase/session-cookies';
import type { NextRequest, NextResponse } from 'next/server';
import type { Database } from '@/lib/supabase/types';
import { hasSupabaseEnv, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/shared';

type MiddlewareAuthResult = {
  hasSession: boolean;
  estadoCuenta?: 'suspendida' | 'no_verificada';
  /** Signed-in account whose usuarios row has no nombre_usuario yet (S4). */
  nombreUsuarioPendiente: boolean;
  /** Signed-in account whose usuarios row lacks nombre, apellido or email (S7). */
  datosCuentaPendientes: boolean;
  /** Signed in with a password that fails the current rule (usuarios.debe_cambiar_contrasena). */
  debeCambiarContrasena: boolean;
  response: NextResponse;
};

type RefreshAuthSessionOptions = {
  /** Check moderation and account setup on protected routes only. */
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

  const adaptador = sessionCookieAdapter(SUPABASE_URL, () => request.cookies.getAll(), ({ name, value, options }) => {
    request.cookies.set(name, value);
    response.cookies.set(name, value, options);
  });
  const supabase = createServerClient<Database, 'public'>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { fetch: authorizedFetch },
    cookies: adaptador
  });

  const {
    data: { user }
  } = await supabase.auth.getUser();

  // A session without the authenticated role would stay in the cookies and break public queries.
  // Not signOut(): it calls Auth first and keeps the session if that call fails.
  const deSesion = user ? [] : request.cookies.getAll().filter(sessionCookieMatcher(SUPABASE_URL));
  if (deSesion.length > 0) {
    const { data: { session } } = await supabase.auth.getSession();
    if (session && rolDelToken(session.access_token) !== 'authenticated') {
      adaptador.setAll(deSesion.map(({ name }) => ({ name, value: '', options: { path: '/', sameSite: 'lax', maxAge: 0 } })));
    }
  }

  if (!user || !revisarNombreUsuario) {
    return {
      hasSession: Boolean(user),
      nombreUsuarioPendiente: false,
      datosCuentaPendientes: false,
      debeCambiarContrasena: false,
      response
    };
  }

  const { data: habilitada, error: errorModeracion } = await supabase.rpc('mi_cuenta_remata_habilitada');
  if (errorModeracion || habilitada !== true) {
    return {
      hasSession: true,
      estadoCuenta: !errorModeracion && habilitada === false ? 'suspendida' : 'no_verificada',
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
