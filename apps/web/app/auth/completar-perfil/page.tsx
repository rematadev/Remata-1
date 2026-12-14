import { redirect } from 'next/navigation';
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
  const currentUser = await getCurrentUser();

  // Si no hay sesión activa, volver al login
  if (currentUser.status !== 'authenticated') {
    redirect('/auth');
  }

  // Si ya tiene perfil completo, ir al destino
  if (currentUser.user.profile) {
    redirectAfterAuth(params.redirect);
  }

  const nombreUsuarioRegistro = await getNombreUsuarioRegistro();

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
            phone={currentUser.user.phone ?? ''}
            redirect={params.redirect}
            nombreUsuarioRegistro={nombreUsuarioRegistro.nombreUsuario}
            nombreUsuarioDisponible={nombreUsuarioRegistro.disponible}
          />
        </div>
      </div>
    </main>
  );
}
