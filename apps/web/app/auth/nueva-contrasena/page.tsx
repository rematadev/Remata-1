import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { NuevaContrasenaForm } from './nueva-contrasena-form';

export const dynamic = 'force-dynamic';

type NuevaContrasenaPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

// The middleware lets every /auth path through, so the session is checked here
// (same as completar-perfil); the action checks it again.
export default async function NuevaContrasenaPage({ searchParams }: NuevaContrasenaPageProps) {
  const params = await searchParams;
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect('/auth');
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Elegí tu contraseña nueva
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Usala desde ahora para ingresar con tu usuario.
          </p>
        </div>

        <div className="auth-surface p-6">
          <NuevaContrasenaForm redirect={params.redirect} />
        </div>
      </div>
    </main>
  );
}
