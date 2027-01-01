import { redirect } from 'next/navigation';
import { leerAlta, rutaAlta } from '@/lib/auth/alta';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { sesionTieneCodigoReciente } from '@/lib/auth/codigo-reciente';
import { redirectAfterAuth } from '@/lib/auth/redirect-after-auth';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CrearAccesoForm } from './crear-acceso-form';

export const dynamic = 'force-dynamic';

type CrearAccesoPageProps = {
  searchParams: Promise<{ redirect?: string; estado?: string }>;
};

// El alta usa un OTP reciente; la acción vuelve a validar el permiso al guardar.
export default async function CrearAccesoPage({ searchParams }: CrearAccesoPageProps) {
  const { redirect: destino, estado } = await searchParams;
  const alta = await leerAlta();
  const ingreso = rutaAlta('/auth', destino);
  const destinoSeguro = new URLSearchParams(ingreso.split('?')[1]).get('redirect');
  const consulta = `/auth/crear-acceso?estado=1${destinoSeguro ? `&redirect=${encodeURIComponent(destinoSeguro)}` : ''}`;
  // Auth puede revocar el OTP cuando la otra pestaña guarda la contraseña.
  // Esta consulta no reutiliza una sesión normal ni da por terminada el alta sin perfil.
  if (estado === '1') {
    const sinPrueba = alta.estado === 'sin-sesion' || alta.estado === 'invalida';
    const mensaje = alta.estado === 'completa' ? 'Tu acceso ya está creado. Ingresá con tu usuario y contraseña.'
      : sinPrueba ? 'No podemos confirmar el alta desde esta pestaña. Si ya creaste tu acceso, ingresá con tu usuario y contraseña.'
      : alta.estado === 'suspendida' ? 'Tu cuenta está suspendida.'
      : 'Todavía no pudimos confirmar el alta. Si la enviaste desde otra pestaña, esperá a que termine y volvé a consultar. Si no se resuelve, contactá a soporte.';
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="auth-surface w-full max-w-sm space-y-4 p-6">
          <h1 className="text-xl font-bold text-remata-ink">Estado del alta</h1>
          <p className="text-sm text-remata-stone">{mensaje}</p>
          {alta.estado !== 'suspendida' && (alta.estado === 'completa' || sinPrueba
            ? <a className="button-primary flex justify-center" href={ingreso}>Ingresar</a>
            : <a className="button-primary flex justify-center" href={consulta}>Volver a consultar</a>)}
        </div>
      </main>
    );
  }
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
              consultaHref={alta.estado === 'ok' ? consulta : undefined}
              altaRestringida={alta.estado === 'ok'} nombreUsuarioSugerido={alta.estado === 'ok' ? alta.nombreSugerido : undefined} />
          )}
        </div>
      </div>
    </main>
  );
}
