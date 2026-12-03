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

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const response = NextResponse.next();

  const { hasSession, response: authResponse } = await refreshAuthSession(request, response);

  if (isPublicRoute(pathname) || pathname.startsWith('/auth')) {
    return authResponse;
  }

  if (isProtectedRoute(pathname) && !hasSession) {
    const loginUrl = new URL('/auth', request.url);
    const redirectTarget = `${pathname}${request.nextUrl.search}`;
    loginUrl.searchParams.set('redirect', redirectTarget);

    const redirectResponse = NextResponse.redirect(loginUrl);

    for (const cookie of authResponse.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }

    return redirectResponse;
  }

  return authResponse;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)']
};
