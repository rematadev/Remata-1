import { textoAviso } from '@/lib/auth/avisos';
import { AceptacionLegal } from '@/components/legales/aceptacion';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { LoginForm } from './login-form';

type AuthPageProps = {
  searchParams: Promise<{ redirect?: string; aviso?: string }>;
};

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const { redirect, aviso } = await searchParams;
  const mensaje = textoAviso(aviso);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">

      {/* Decorative bg ring */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-1/4 left-1/2 -translate-x-1/2 rounded-full border-[60px] border-remata-surface-soft"
          style={{
            width: '60vw', height: '60vw',
          }}
        />
      </div>

      <div className="relative w-full max-w-sm">

        {/* Branding */}
        <div className="mb-8 text-center">
          <h1
            className="text-3xl font-black text-remata-ink"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Entrá a <span className="italic text-remata-orange">Remata</span>
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            Ingresá con tu usuario y contraseña.
          </p>
        </div>

        {/* Formulario */}
        <div className="auth-surface p-6">
          {mensaje && <p className="feedback-success mb-4" role="status">{mensaje}</p>}
          <LoginForm redirect={redirect} />
        </div>

        <p className="mt-4 text-center text-sm text-remata-stone">
          ¿No tenés cuenta?{' '}
          <a href={buildAuthPath('/auth/registro', redirect)} className="font-semibold text-remata-orange hover:underline">
            Creá una
          </a>
        </p>

        <p className="mt-3 text-center text-sm text-remata-stone">
          <a href={buildAuthPath('/auth/celular', redirect)} className="underline hover:text-remata-ink">
            Crear acceso para una cuenta anterior
          </a>
        </p>

        {/* Nota legal */}
        <p className="mt-4 text-center text-sm leading-relaxed text-remata-secondary">
          La otra persona de una compra puede ver tu número para coordinar la entrega.
        </p>
        <AceptacionLegal />
      </div>
    </main>
  );
}
