export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Forzar mock mode: NEXT_PUBLIC_MOCK_MODE=true en .env.local */
export const MOCK_MODE = process.env.NEXT_PUBLIC_MOCK_MODE === 'true';

export function hasSupabaseEnv() {
  if (MOCK_MODE) return false;
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}
