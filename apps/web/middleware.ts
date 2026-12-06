import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { refreshAuthSession } from '@/lib/supabase/middleware';

const protectedPrefixes = ['/perfil', '/mis-subastas', '/mis-ordenes', '/publicar', '/vender', '/tienda/editar', '/ordenes'] as const;
const publicExactRoutes = new Set(['/', '/subastas']);
const publicDynamicPrefixes = ['/subastas/', '/tiendas/', '/producto/'];

function isPublicRoute(pathname: string) {
  if (publicExactRoutes.has(pathname)) {
    return true;
  }

  return publicDynamicPrefixes.some((prefix) => pathname.startsWith(prefix));
}

function isProtectedRoute(pathname: string) {
  return protectedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function redirectWithAuthCookies(request: NextRequest, pathname: string, authResponse: NextResponse) {
  const url = new URL(pathname, request.url);
  url.searchParams.set('redirect', `${request.nextUrl.pathname}${request.nextUrl.search}`);

  const redirectResponse = NextResponse.redirect(url);

  for (const cookie of authResponse.cookies.getAll()) {
    redirectResponse.cookies.set(cookie);
  }

  return redirectResponse;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const response = NextResponse.next();
  const isProtected = isProtectedRoute(pathname);

  const {
    hasSession,
    nombreUsuarioPendiente,
    datosCuentaPendientes,
    debeCambiarContrasena,
    response: authResponse
  } = await refreshAuthSession(request, response, { revisarNombreUsuario: isProtected });

  // /auth/* is never gated, so the gates below cannot loop.
  if (isPublicRoute(pathname) || pathname.startsWith('/auth')) {
    return authResponse;
  }

  if (isProtected && !hasSession) {
    return redirectWithAuthCookies(request, '/auth', authResponse);
  }

  // A password that fails the current rule is replaced before anything else (L3).
  if (isProtected && debeCambiarContrasena) {
    return redirectWithAuthCookies(request, '/auth/actualizar-contrasena', authResponse);
  }

  // Accounts from before usernames choose usuario + contraseña (S4).
  if (isProtected && nombreUsuarioPendiente) {
    return redirectWithAuthCookies(request, '/auth/crear-acceso', authResponse);
  }

  // Then accounts missing nombre, apellido or email fill them in (S7).
  if (isProtected && datosCuentaPendientes) {
    return redirectWithAuthCookies(request, '/auth/completar-datos', authResponse);
  }

  return authResponse;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)']
};
