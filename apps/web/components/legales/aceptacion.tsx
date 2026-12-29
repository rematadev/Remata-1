import type { Route } from 'next';
import Link from 'next/link';
import { legalesCompletos } from '@/lib/legales/responsable';

const enlace = 'inline-flex min-h-11 items-center px-2 font-semibold underline';

export function AceptacionLegal() {
  if (!legalesCompletos()) return null;
  return (
    <div className="mt-4 text-center text-sm text-remata-secondary">
      <p>Al continuar, aceptás estos textos:</p>
      <p className="flex flex-wrap justify-center">
        <Link href={'/terminos' as Route} className={enlace}>Términos de Servicio</Link>
        <Link href={'/privacidad' as Route} className={enlace}>Política de Privacidad</Link>
      </p>
    </div>
  );
}
