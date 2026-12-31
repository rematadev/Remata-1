import { redirect } from 'next/navigation';
import { VerifyOtpForm } from './verify-otp-form';
import { formatBoliviaPhone } from '@/lib/validations/auth/phone';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { SI_NO_LLEGA } from '@/lib/auth/codigos-sms';

type VerificarPageProps = {
  searchParams: Promise<{ phone?: string; redirect?: string; modo?: string; envio?: string }>;
};

export default async function AuthVerificarPage({ searchParams }: VerificarPageProps) {
  const params = await searchParams;

  // Si no hay phone en los params, volver al paso 1
  if (!params.phone) {
    redirect('/auth');
  }

  const phoneFormatted = formatBoliviaPhone(params.phone);
  const esRegistro = params.modo === 'registro';
  const limitado = esRegistro && params.envio === 'limite';

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {/* Header */}
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
            {esRegistro ? 'Verificá tu celular' : 'Verificá tu celular para crear tu acceso'}
          </h1>
          <p className="mt-2 text-sm text-remata-stone">
            {limitado ? 'Pediste muchos códigos seguidos y no te mandamos uno nuevo. Si ya te llegó un SMS al ' : esRegistro ? 'Enviamos un SMS al ' : 'Si recibiste un SMS al '}
            <span className="font-semibold text-remata-ink">+591 {phoneFormatted}</span>
            {limitado
              ? ', ingresá el código de 6 dígitos. Si no, esperá unos minutos y volvé a ingresar.'
              : esRegistro ? '. Ingresá el código de 6 dígitos.' : `, ingresá el código de 6 dígitos. ${SI_NO_LLEGA}`}
          </p>
        </div>

        {/* Formulario */}
        <div className="auth-surface p-6">
          <VerifyOtpForm
            phone={params.phone}
            redirect={params.redirect}
            modo={esRegistro ? 'registro' : undefined}
          />
        </div>

        {/* Volver */}
        <p className="mt-4 text-center text-xs text-remata-stone">
          ¿Número incorrecto?{' '}
          <a href={buildAuthPath(esRegistro ? '/auth/registro' : '/auth/celular', params.redirect)} className="font-semibold text-remata-orange hover:underline">
            Cambiarlo
          </a>
        </p>
      </div>
    </main>
  );
}
