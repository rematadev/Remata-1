import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import type { SupabasePublicClient } from '@/lib/supabase/server';
import { hasSupabaseEnv, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/shared';
import {
  isCookieDeletion, sessionCookieMatcher, sessionMarker, withSessionLifetime, type CookieWrite
} from '@/lib/supabase/session-cookies';

export async function createPendingSupabaseClient(): Promise<{
  client: SupabasePublicClient;
  commit: (mantener: boolean) => void;
} | null> {
  if (!hasSupabaseEnv() || !SUPABASE_URL || !SUPABASE_ANON_KEY) return null;

  const cookieStore = await cookies();
  const isSessionCookie = sessionCookieMatcher(SUPABASE_URL);
  const staged = new Map<string, CookieWrite>();
  const client: SupabasePublicClient = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      // Never let the staged client see the browser's previous session.
      getAll: () => [...staged.values()].filter((cookie) => !isCookieDeletion(cookie)),
      setAll(batch: CookieWrite[]) {
        for (const cookie of batch) staged.set(cookie.name, cookie);
      }
    }
  });

  return {
    client,
    commit(mantener) {
      const auth = [...staged.values()].find((cookie) => isSessionCookie(cookie) && !isCookieDeletion(cookie));
      if (!auth) return;

      const marker = sessionMarker(mantener);
      const previous = cookieStore.getAll();
      // The SDK cannot clear old browser chunks itself: its cookie jar was deliberately isolated.
      for (const cookie of previous) {
        if (isSessionCookie(cookie) && !staged.has(cookie.name)) {
          cookieStore.set(cookie.name, '', { ...auth.options, maxAge: 0 });
        }
      }
      for (const cookie of staged.values()) {
        const { name, value, options } = cookie;
        cookieStore.set(name, value, !mantener && isSessionCookie(cookie) && !isCookieDeletion(cookie)
          ? withSessionLifetime(options)
          : options);
      }
      if (!mantener || previous.some(({ name }) => name === marker.name)) {
        cookieStore.set(marker.name, marker.value, marker.options);
      }
      staged.clear();
    }
  };
}
