import { redirect } from 'next/navigation';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { sesionTieneCodigoReciente } from '@/lib/auth/codigo-reciente';
import { resolveAuthRedirect } from '@/lib/auth/resolve-auth-redirect';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CrearAccesoForm } from './crear-acceso-form';

export const dynamic = 'force-dynamic';

type CrearAccesoPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

/**
 * Accounts from before usernames (S4) choose usuario + contraseña here. The
 * middleware sends them here from protected routes; this page needs a session
 * from an SMS code verified in the last 10 minutes (it sets a password), else
 * it sends them to the legacy SMS entry. The action checks everything again.
 */
export default async function CrearAccesoPage({ searchParams }: CrearAccesoPageProps) {
  const { redirect: destino } = await searchParams;
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    redirect(resolveAuthRedirect(destino));
  }

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user || !(await sesionTieneCodigoReciente(supabase))) {
    redirect(buildAuthPath('/auth/celular', destino));
  }

  const { data: perfil, error } = await supabase
    .schema('public')
    .from('usuarios')
    .select('nombre_usuario')
    .eq('id', user.id)
    .maybeSingle();

  if (!error && !perfil) {
    redirect(buildAuthPath('/auth/completar-perfil', destino));
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Elegí tu usuario y contraseña
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Desde ahora vas a entrar a Remata con tu usuario y contraseña, sin esperar un código.
          </p>
        </div>

        <div className="auth-surface p-6">
          {error ? (
            <div className="feedback-error" role="alert">
              No pudimos revisar tu cuenta en este momento. Recargá la página en un rato.
            </div>
          ) : (
            <CrearAccesoForm redirect={destino} nombreUsuarioActual={perfil?.nombre_usuario ?? null} />
          )}
        </div>
      </div>
    </main>
  );
}
