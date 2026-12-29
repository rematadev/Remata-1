import type { AuthRedirectTarget } from '@/lib/types/auth';

const allowedRedirectTargets: AuthRedirectTarget[] = [
  '/perfil',
  '/mis-subastas',
  '/mis-ordenes',
  '/publicar',
  '/vender'
];

export const DEFAULT_AUTH_REDIRECT = '/subastas';

// Rutas exactas: no admiten otros descendientes.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const EXACT_PATHS = new RegExp(`^/(lives(/estudio)?(/${UUID})?|ordenes/(live/)?${UUID})$`, 'i');

function getRedirectPathname(value: string) {
  if (!value.startsWith('/') || value.startsWith('//')) {
    return null;
  }

  return value.split('?')[0] ?? null;
}

export function isAllowedAuthRedirect(value: string) {
  const pathname = getRedirectPathname(value);

  if (!pathname) {
    return false;
  }

  if (pathname === '/lives/ayudar' || EXACT_PATHS.test(pathname)) {
    return true;
  }

  return allowedRedirectTargets.some((target) => pathname === target || pathname.startsWith(`${target}/`));
}

export function resolveAuthRedirect(redirect?: string | null) {
  if (!redirect) {
    return DEFAULT_AUTH_REDIRECT;
  }

  return isAllowedAuthRedirect(redirect) ? redirect : DEFAULT_AUTH_REDIRECT;
}
