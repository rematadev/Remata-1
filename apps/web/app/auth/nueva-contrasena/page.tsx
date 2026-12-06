import { redirect } from 'next/navigation';
import { sesionTieneCodigoReciente } from '@/lib/auth/codigo-reciente';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { NuevaContrasenaForm } from './nueva-contrasena-form';

export const dynamic = 'force-dynamic';

type NuevaContrasenaPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

// The middleware lets every /auth path through, so the session is checked here;
// the action checks it again. Only a session from an SMS code verified in the
// last 10 minutes may change the password. Mock mode (no Supabase) renders.
export default async function NuevaContrasenaPage({ searchParams }: NuevaContrasenaPageProps) {
  const params = await searchParams;
  const supabase = await createServerSupabaseClient();

  if (supabase) {
    const {
      data: { user }
    } = await supabase.auth.getUser();

    if (!user || !(await sesionTieneCodigoReciente(supabase))) {
      redirect('/auth/recuperar');
    }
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
