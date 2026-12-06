import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { RegistroForm } from './registro-form';

type RegistroPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

export default async function RegistroPage({ searchParams }: RegistroPageProps) {
  const { redirect } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="relative w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1
            className="text-3xl font-black text-remata-ink"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Creá tu cuenta en <span className="italic text-remata-orange">Remata</span>
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Elegí tu usuario y contraseña. Te mandamos un código SMS para verificar tu celular.
          </p>
        </div>

        <div className="auth-surface p-6">
          <RegistroForm redirect={redirect} />
        </div>

        <p className="mt-4 text-center text-xs text-remata-stone">
          ¿Ya tenés cuenta?{' '}
          <a href={buildAuthPath('/auth', redirect)} className="font-semibold text-remata-orange hover:underline">
            Ingresá
          </a>
        </p>
      </div>
    </main>
  );
}
