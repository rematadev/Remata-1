import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { resolveAuthRedirect } from './resolve-auth-redirect';

export function redirectAfterAuth(destination?: string | null): never {
  // The existing auth allowlist accepts URL query strings and dynamic descendants.
  // Next's generated route types cannot represent that runtime policy.
  redirect(resolveAuthRedirect(destination) as Route);
}
