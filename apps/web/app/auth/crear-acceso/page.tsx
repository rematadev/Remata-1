import { redirect } from 'next/navigation';
import { leerAlta, rutaAlta } from '@/lib/auth/alta';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { sesionTieneCodigoReciente } from '@/lib/auth/codigo-reciente';
import { redirectAfterAuth } from '@/lib/auth/redirect-after-auth';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CrearAccesoForm } from './crear-acceso-form';

export const dynamic = 'force-dynamic';

type CrearAccesoPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

// El alta usa un OTP reciente; la acción vuelve a validar el permiso al guardar.
export default async function CrearAccesoPage({ searchParams }: CrearAccesoPageProps) {
  const { redirect: destino } = await searchParams;
  const alta = await leerAlta();
  let nombreUsuarioActual: string | null = null;
  let error = alta.estado === 'error' || alta.estado === 'suspendida';
  if (alta.estado === 'ok') {
    if (alta.datosPendientes) redirect(rutaAlta('/auth/completar-perfil', destino));
  } else if (alta.estado === 'completa') {
    redirect(rutaAlta('/auth', destino));
  } else if (alta.estado === 'invalida') {
    redirect(rutaAlta('/auth/celular', destino));
  } else if (alta.estado === 'sin-sesion') {
    const supabase = await createServerSupabaseClient();
    if (!supabase) redirectAfterAuth(destino);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !(await sesionTieneCodigoReciente(supabase))) {
      redirect(buildAuthPath('/auth/celular', destino));
    }
    const { data: perfil, error: errorPerfil } = await supabase
      .schema('public').from('usuarios').select('nombre_usuario').eq('id', user.id).maybeSingle();
    if (!errorPerfil && !perfil) redirect(buildAuthPath('/auth/completar-perfil', destino));
    error = Boolean(errorPerfil);
    nombreUsuarioActual = perfil?.nombre_usuario ?? null;
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Elegí tu usuario y contraseña
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Cuando termines, usá tu usuario y contraseña para entrar a Remata.
          </p>
        </div>

        <div className="auth-surface p-6">
          {error ? (
            <div className="feedback-error" role="alert">
              {alta.estado === 'suspendida' ? 'Tu cuenta está suspendida.' : 'No pudimos revisar tu cuenta en este momento. Recargá la página en un rato.'}
            </div>
          ) : (
            <CrearAccesoForm redirect={destino} nombreUsuarioActual={nombreUsuarioActual}
              altaRestringida={alta.estado === 'ok'} nombreUsuarioSugerido={alta.estado === 'ok' ? alta.nombreSugerido : undefined} />
          )}
        </div>
      </div>
    </main>
  );
}
