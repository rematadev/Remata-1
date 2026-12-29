import { redirect } from 'next/navigation';
import { leerAlta, rutaAlta } from '@/lib/auth/alta';
import { redirectAfterAuth } from '@/lib/auth/redirect-after-auth';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getNombreUsuarioRegistro } from '@/lib/auth/queries/get-nombre-usuario-registro';
import { CompleteProfileForm } from './complete-profile-form';

export const dynamic = 'force-dynamic';

type CompletarPerfilPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

export default async function CompletarPerfilPage({ searchParams }: CompletarPerfilPageProps) {
  const params = await searchParams;
  const alta = await leerAlta();
  let phone: string;
  let nombreUsuarioRegistro: Awaited<ReturnType<typeof getNombreUsuarioRegistro>> | undefined;
  if (alta.estado === 'ok') {
    if (!alta.datosPendientes) redirect(rutaAlta('/auth/crear-acceso', params.redirect));
    phone = alta.telefono;
  } else {
    if (alta.estado === 'completa') redirect(rutaAlta('/auth', params.redirect));
    if (alta.estado !== 'sin-sesion') redirect(rutaAlta('/auth/celular', params.redirect));
    const currentUser = await getCurrentUser();
    if (currentUser.status !== 'authenticated') redirect('/auth');
    if (currentUser.user.profile) redirectAfterAuth(params.redirect);
    phone = currentUser.user.phone ?? '';
    nombreUsuarioRegistro = await getNombreUsuarioRegistro();
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {/* Header */}
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Completá tu perfil
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Un último paso para dejar tu cuenta lista.
          </p>
        </div>

        {/* Formulario */}
        <div className="auth-surface p-6">
          <CompleteProfileForm
            phone={phone}
            redirect={params.redirect}
            nombreUsuarioRegistro={nombreUsuarioRegistro?.nombreUsuario}
            nombreUsuarioDisponible={nombreUsuarioRegistro?.disponible}
            valoresIniciales={alta.estado === 'ok' ? alta.datosIniciales : undefined}
            altaRestringida={alta.estado === 'ok'}
          />
        </div>
      </div>
    </main>
  );
}
