import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/types';
import { MOCK_MODE, SUPABASE_URL } from '@/lib/supabase/shared';

// "server-only" is not installed: fail loudly if a client bundle ever pulls this in.
if (typeof window !== 'undefined') {
  throw new Error('lib/supabase/admin solo puede usarse en el servidor.');
}

export type SupabaseAdminClient = ReturnType<typeof createClient<Database>>;

/**
 * Service-role client (bypasses RLS). Server-only: use it only for the
 * functions granted to service_role, e.g. telefono_de_usuario at login.
 * Returns null without SUPABASE_SERVICE_ROLE_KEY / URL or in mock mode.
 */
export function createAdminSupabaseClient(): SupabaseAdminClient | null {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (MOCK_MODE || !SUPABASE_URL || !serviceRoleKey) {
    return null;
  }

  return createClient<Database>(SUPABASE_URL, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}
