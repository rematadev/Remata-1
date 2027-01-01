import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { refreshAuthSession } from '@/lib/supabase/middleware';

const protectedPrefixes = ['/admin', '/perfil', '/mis-subastas', '/mis-ordenes', '/publicar', '/vender', '/tienda/editar', '/ordenes'] as const;
const publicExactRoutes = new Set(['/', '/subastas', '/lives']);
const publicDynamicPrefixes = ['/subastas/', '/tiendas/', '/producto/', '/lives/'];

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

const PANTALLA_RESTRINGIDA = '/auth/cuenta-restringida';

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const response = NextResponse.next();
  const isProtected = isProtectedRoute(pathname);

  const {
    hasSession,
    estadoCuenta,
    nombreUsuarioPendiente,
    datosCuentaPendientes,
    debeCambiarContrasena,
    response: authResponse
  } = await refreshAuthSession(request, response, { revisarNombreUsuario: isProtected });

  // /auth/* is never gated, so the gates below cannot loop.
  if (isPublicRoute(pathname) || pathname.startsWith('/auth')) {
    if (pathname === PANTALLA_RESTRINGIDA) authResponse.headers.set('cache-control', 'private, no-store');
    return authResponse;
  }

  if (isProtected && !hasSession) {
    return redirectWithAuthCookies(request, '/auth', authResponse);
  }

  if (isProtected && estadoCuenta) {
    // Las páginas van a la pantalla que lo explica; las acciones (POST) siguen rechazadas.
    if (request.method === 'GET' || request.method === 'HEAD') {
      const redireccion = redirectWithAuthCookies(request, PANTALLA_RESTRINGIDA, authResponse);
      redireccion.headers.set('cache-control', 'private, no-store');
      return redireccion;
    }
    const suspendida = estadoCuenta === 'suspendida';
    const blockedResponse = new NextResponse(
      suspendida ? 'Tu cuenta está suspendida.' : 'No pudimos verificar tu cuenta. Intentá de nuevo.',
      {
        status: suspendida ? 403 : 503,
        headers: { 'cache-control': 'private, no-store', 'content-type': 'text/plain; charset=utf-8' }
      }
    );
    for (const cookie of authResponse.cookies.getAll()) {
      blockedResponse.cookies.set(cookie);
    }
    return blockedResponse;
  }

  // For an enabled account, replace a password that fails the current rule before onboarding (L3).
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
