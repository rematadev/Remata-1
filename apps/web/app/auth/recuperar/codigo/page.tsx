import { redirect } from 'next/navigation';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { SI_NO_LLEGA } from '@/lib/auth/codigos-sms';
import { CodigoRecuperacionForm, ReenviarCodigoForm } from './codigo-form';

type RecuperarCodigoPageProps = {
  searchParams: Promise<{ usuario?: string; redirect?: string }>;
};

/**
 * Own route instead of /auth/verificar?modo=recuperar: verificar needs the
 * phone in the URL and in a hidden field, and recovery may only carry the username.
 */
export default async function RecuperarCodigoPage({ searchParams }: RecuperarCodigoPageProps) {
  const params = await searchParams;

  if (!params.usuario) {
    redirect('/auth/recuperar');
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            Ingresá el código
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Si el usuario existe, te enviamos un código al celular registrado. Ingresá el código de 6 dígitos. {SI_NO_LLEGA}
          </p>
        </div>

        <div className="auth-surface flex flex-col gap-4 p-6">
          <CodigoRecuperacionForm usuario={params.usuario} redirect={params.redirect} />
          <ReenviarCodigoForm usuario={params.usuario} redirect={params.redirect} />
        </div>

        <p className="mt-4 text-center text-xs text-remata-stone">
          ¿Usuario incorrecto?{' '}
          <a
            href={buildAuthPath('/auth/recuperar', params.redirect)}
            className="font-semibold text-remata-orange hover:underline"
          >
            Cambiarlo
          </a>
        </p>
      </div>
    </main>
  );
}
