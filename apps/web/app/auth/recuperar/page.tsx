import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { RecuperarForm } from './recuperar-form';

type RecuperarPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

export default async function RecuperarPage({ searchParams }: RecuperarPageProps) {
  const { redirect } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="relative w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1
            className="text-3xl font-black text-remata-ink"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Recuperá tu <span className="italic text-remata-orange">contraseña</span>
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Ingresá tu usuario y te mandamos un código SMS al celular registrado.
          </p>
        </div>

        <div className="auth-surface p-6">
          <RecuperarForm redirect={redirect} />
        </div>

        <p className="mt-4 text-center text-xs text-remata-stone">
          ¿Te acordaste?{' '}
          <a href={buildAuthPath('/auth', redirect)} className="font-semibold text-remata-orange hover:underline">
            Volver a ingresar
          </a>
        </p>
      </div>
    </main>
  );
}
