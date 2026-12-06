import { redirect } from 'next/navigation';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { resolveAuthRedirect } from '@/lib/auth/resolve-auth-redirect';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CompletarDatosForm } from './completar-datos-form';

export const dynamic = 'force-dynamic';

type CompletarDatosPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

/**
 * Existing accounts (S7) fill in nombre, apellido and email before using the
 * app. The middleware sends them here from protected routes; accounts that
 * already have the three go straight to their destination.
 */
export default async function CompletarDatosPage({ searchParams }: CompletarDatosPageProps) {
  const { redirect: destino } = await searchParams;
  const supabase = await createServerSupabaseClient();

  if (!supabase) {
    redirect(resolveAuthRedirect(destino));
  }

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(buildAuthPath('/auth', destino));
  }

  const { data: perfil, error } = await supabase
    .schema('public')
    .from('usuarios')
    .select('nombre, apellido, email, ciudad, zona, mostrar_telefono')
    .eq('id', user.id)
    .maybeSingle();

  if (!error && !perfil) {
    redirect(buildAuthPath('/auth/completar-perfil', destino));
  }

  if (perfil?.nombre && perfil.apellido && perfil.email) {
    redirect(resolveAuthRedirect(destino));
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Completá tus datos
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Para seguir usando Remata necesitamos tu nombre, apellido y email.
          </p>
        </div>

        <div className="auth-surface p-6">
          {error ? (
            <div className="feedback-error" role="alert">
              No pudimos revisar tu cuenta en este momento. Recargá la página en un rato.
            </div>
          ) : (
            <CompletarDatosForm
              redirect={destino}
              valoresIniciales={{
                nombre: perfil?.nombre,
                apellido: perfil?.apellido,
                email: perfil?.email,
                ciudad: perfil?.ciudad,
                zona: perfil?.zona,
                mostrarTelefono: perfil?.mostrar_telefono
              }}
            />
          )}
        </div>
      </div>
    </main>
  );
}
