import { redirect } from 'next/navigation';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { METODOS_INGRESO_RECIENTE, sesionTieneAutenticacionReciente } from '@/lib/auth/codigo-reciente';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ActualizarContrasenaForm } from './actualizar-contrasena-form';

export const dynamic = 'force-dynamic';

type ActualizarContrasenaPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

/**
 * Forced change (L3): the login or the middleware sends here accounts whose
 * password fails the current rule. Needs a password sign-in or SMS code from
 * the last 10 minutes; an older session logs in again. The action checks
 * everything again. Mock mode (no Supabase) renders.
 */
export default async function ActualizarContrasenaPage({ searchParams }: ActualizarContrasenaPageProps) {
  const { redirect: destino } = await searchParams;
  const supabase = await createServerSupabaseClient();

  if (supabase) {
    const {
      data: { user }
    } = await supabase.auth.getUser();

    if (!user) {
      redirect(buildAuthPath('/auth', destino));
    }

    if (!(await sesionTieneAutenticacionReciente(supabase, METODOS_INGRESO_RECIENTE))) {
      // L4: end the stale session first, so logging in again starts clean and
      // a still-flagged session cannot bounce between /auth and this page.
      // Local scope: only this device; the user's other sessions stay.
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });

      if (signOutError) {
        console.error('[actualizar-contrasena] no se pudo cerrar la sesión vencida', {
          code: signOutError.code,
          message: signOutError.message
        });
      }
      redirect(buildAuthPath('/auth', destino));
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Actualizá tu contraseña
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Por seguridad, ahora pedimos contraseñas más fuertes. Elegí una nueva para seguir.
          </p>
        </div>

        <div className="auth-surface p-6">
          <ActualizarContrasenaForm redirect={destino} />
        </div>
      </div>
    </main>
  );
}
