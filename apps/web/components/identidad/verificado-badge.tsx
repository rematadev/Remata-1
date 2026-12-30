import { BadgeCheck } from 'lucide-react';

export const EXPLICACION_VERIFICADO = 'Remata comprobó su identidad';

const PILL = 'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-sky-700 px-2 py-0.5 text-xs font-bold leading-4 text-white';

function Marca() {
  return (
    <>
      <BadgeCheck className="h-3 w-3" aria-hidden="true" />
      Verificado
    </>
  );
}

type Props = {
  /**
   * compacta: dentro de tarjetas y enlaces. completa: con la explicación a la vista.
   * tocable: la explicación aparece al tocarla (no usar dentro de un enlace o botón).
   */
  variante?: 'compacta' | 'completa' | 'tocable';
};

export function VerificadoBadge({ variante = 'compacta' }: Props) {
  if (variante === 'tocable') {
    return (
      <details className="relative shrink-0">
        <summary className={`${PILL} relative cursor-pointer list-none before:absolute before:-inset-3 before:content-[''] [&::-webkit-details-marker]:hidden`}>
          <Marca />
        </summary>
        <p className="absolute left-0 top-full z-10 mt-1 w-max max-w-[13rem] rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium leading-snug text-remata-ink shadow-lg">
          {EXPLICACION_VERIFICADO}
        </p>
      </details>
    );
  }
  if (variante === 'completa') {
    return (
      <span className="flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span className={PILL}><Marca /></span>
        <span className="text-xs text-remata-stone">{EXPLICACION_VERIFICADO}</span>
      </span>
    );
  }
  return (
    <span className={PILL} title={EXPLICACION_VERIFICADO}>
      <Marca />
      <span className="sr-only">: {EXPLICACION_VERIFICADO}</span>
    </span>
  );
}
