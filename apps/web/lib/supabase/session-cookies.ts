import { isChunkLike, type CookieOptions, type SetAllCookies } from '@supabase/ssr';

type Cookie = { name: string; value: string };
export type CookieWrite = Parameters<SetAllCookies>[0][number];

// Only a lifetime preference; never used as evidence of authentication or device trust.
const SESSION_MARKER = 'remata-sesion-temporal';

export function sessionCookieMatcher(url: string) {
  // Match supabase-js's default storage key without changing it for existing sessions.
  const key = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
  return ({ name }: Pick<Cookie, 'name'>) => isChunkLike(name, key);
}

export function isCookieDeletion({ value, options }: CookieWrite) {
  return value === '' || (options.maxAge !== undefined && options.maxAge <= 0);
}

export function withSessionLifetime(options: CookieOptions): CookieOptions {
  const sessionOptions = { ...options };
  delete sessionOptions.maxAge;
  delete sessionOptions.expires;
  return sessionOptions;
}

export function hasSessionMarker(cookies: Cookie[]) {
  return cookies.some(({ name, value }) => name === SESSION_MARKER && value === '1');
}

export function sessionMarker(mantener: boolean): CookieWrite {
  return {
    name: SESSION_MARKER,
    value: mantener ? '' : '1',
    options: { path: '/', sameSite: 'lax', ...(mantener ? { maxAge: 0 } : {}) }
  };
}

export function sessionCookieAdapter(url: string, getAll: () => Cookie[], write: (cookie: CookieWrite) => void) {
  const isSessionCookie = sessionCookieMatcher(url);
  return {
    getAll,
    setAll(batch: CookieWrite[]) {
      const session = batch.filter(isSessionCookie);
      const temporal = session.length > 0 && hasSessionMarker(getAll());
      for (const cookie of batch) {
        write(temporal && isSessionCookie(cookie) && !isCookieDeletion(cookie)
          ? { ...cookie, options: withSessionLifetime(cookie.options) }
          : cookie);
      }
      // A batch can delete stale chunks during a refresh; only a full removal resets the choice.
      if (temporal && session.every(isCookieDeletion)) write(sessionMarker(true));
    }
  };
}
