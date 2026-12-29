import { AceptacionLegal } from '@/components/legales/aceptacion';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { PhoneForm } from '../phone-form';

type AuthCelularPageProps = {
  searchParams: Promise<{ redirect?: string }>;
};

/** Legacy login by SMS code, for accounts created before usuario + contraseña. */
export default async function AuthCelularPage({ searchParams }: AuthCelularPageProps) {
  const { redirect } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="relative w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1
            className="text-3xl font-black text-remata-ink"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Entrá con tu <span className="italic text-remata-orange">celular</span>
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Solo para cuentas creadas antes de los nombres de usuario: ingresá tu celular y te
            mandamos un código SMS. Después elegís tu usuario y contraseña.
          </p>
        </div>

        <div className="auth-surface p-6">
          <PhoneForm redirect={redirect} />
        </div>

        <p className="mt-4 text-center text-xs text-remata-stone">
          <a href={buildAuthPath('/auth', redirect)} className="font-semibold text-remata-orange hover:underline">
            Entrar con usuario y contraseña
          </a>
        </p>

        <p className="mt-4 text-center text-sm leading-relaxed text-remata-stone">
          La otra persona de una compra puede ver tu número para coordinar la entrega.
        </p>
        <AceptacionLegal />
      </div>
    </main>
  );
}
