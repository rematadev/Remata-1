import { authorizedFetch } from './authorized-fetch';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { sessionCookieAdapter } from '@/lib/supabase/session-cookies';
import type { Database } from '@/lib/supabase/types';
import { hasSupabaseEnv, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/shared';

export type SupabasePublicClient = ReturnType<typeof createServerClient<Database, 'public', Database['public']>>;

export async function createServerSupabaseClient(): Promise<SupabasePublicClient | null> {
  if (!hasSupabaseEnv() || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient<Database, 'public', Database['public']>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { fetch: authorizedFetch },
    cookies: sessionCookieAdapter(SUPABASE_URL, () => cookieStore.getAll(), ({ name, value, options }) => {
      cookieStore.set(name, value, options);
    })
  });
}
