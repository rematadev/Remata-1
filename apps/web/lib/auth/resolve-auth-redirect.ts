import type { AuthRedirectTarget } from '@/lib/types/auth';

const allowedRedirectTargets: AuthRedirectTarget[] = [
  '/perfil',
  '/mis-subastas',
  '/mis-ordenes',
  '/publicar',
  '/vender'
];

export const DEFAULT_AUTH_REDIRECT = '/subastas';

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

  return allowedRedirectTargets.some((target) => pathname === target || pathname.startsWith(`${target}/`));
}

export function resolveAuthRedirect(redirect?: string | null) {
  if (!redirect) {
    return DEFAULT_AUTH_REDIRECT;
  }

  return isAllowedAuthRedirect(redirect) ? redirect : DEFAULT_AUTH_REDIRECT;
}
