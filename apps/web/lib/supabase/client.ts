import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import type { Database } from '@/lib/supabase/types';
import { conservarConexion } from '@/lib/supabase/reconectar';
import { sessionCookieAdapter } from '@/lib/supabase/session-cookies';
import { hasSupabaseEnv, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/shared';

type SupabasePublicClient = ReturnType<typeof createBrowserClient<Database, 'public', Database['public']>>;

export function createBrowserSupabaseClient(): SupabasePublicClient | null {
  if (!hasSupabaseEnv() || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return null;
  }

  const options = typeof document === 'undefined' ? undefined : {
    cookies: sessionCookieAdapter(SUPABASE_URL, () => parseCookieHeader(document.cookie), ({ name, value, options }) => {
      document.cookie = serializeCookieHeader(name, value, options);
    })
  };
  const cliente = createBrowserClient<Database, 'public', Database['public']>(SUPABASE_URL, SUPABASE_ANON_KEY, options);
  conservarConexion(cliente.realtime);
  return cliente;
}
