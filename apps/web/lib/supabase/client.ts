import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/lib/supabase/types';
import { hasSupabaseEnv, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/shared';

type SupabasePublicClient = ReturnType<typeof createBrowserClient<Database, 'public', Database['public']>>;

export function createBrowserSupabaseClient(): SupabasePublicClient | null {
  if (!hasSupabaseEnv() || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return null;
  }

  return createBrowserClient<Database, 'public', Database['public']>(SUPABASE_URL, SUPABASE_ANON_KEY);
}
