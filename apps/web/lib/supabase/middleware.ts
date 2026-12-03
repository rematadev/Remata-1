import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import type { Database } from '@/lib/supabase/types';
import { hasSupabaseEnv, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/shared';

type MiddlewareAuthResult = {
  hasSession: boolean;
  response: NextResponse;
};

export async function refreshAuthSession(request: NextRequest, response: NextResponse): Promise<MiddlewareAuthResult> {
  if (!hasSupabaseEnv() || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    // Sin Supabase → mock mode: simular sesión activa para que las pages
    // puedan renderizar con MOCK_CURRENT_USER sin ser bloqueadas
    return {
      hasSession: true,
      response
    };
  }

  const supabase = createServerClient<Database, 'public'>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      get(name: string) {
        return request.cookies.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        request.cookies.set({ name, value, ...options });
        response.cookies.set({ name, value, ...options });
      },
      remove(name: string, options: CookieOptions) {
        request.cookies.set({ name, value: '', ...options });
        response.cookies.set({ name, value: '', ...options, maxAge: 0 });
      }
    }
  });

  const {
    data: { user }
  } = await supabase.auth.getUser();

  return {
    hasSession: Boolean(user),
    response
  };
}
