import { textoAviso } from '@/lib/auth/avisos';
import { AceptacionLegal } from '@/components/legales/aceptacion';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { PhoneForm } from '../phone-form';

type AuthCelularPageProps = {
  searchParams: Promise<{ redirect?: string; aviso?: string }>;
};

export default async function AuthCelularPage({ searchParams }: AuthCelularPageProps) {
  const { redirect, aviso } = await searchParams;
  const mensaje = textoAviso(aviso);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="relative w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1
            className="text-3xl font-black text-remata-ink"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Crear acceso para una cuenta anterior
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Si tu cuenta es anterior y todavía no tiene usuario, verificá tu celular y elegí un usuario y una contraseña antes de entrar. Solo tenés que hacerlo una vez.
          </p>
        </div>

        <div className="auth-surface p-6">
          {mensaje && <p className="feedback-error mb-4" role="alert">{mensaje}</p>}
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
