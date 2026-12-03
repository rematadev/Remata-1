import Link from 'next/link';
import type { Route } from 'next';
import type { SubastaFeedItem } from '@/lib/subastas/types';
import { SubastaCard } from '@/components/subastas/subasta-card';

type SubastasShowcaseProps = {
  titulo: string;
  subtitulo: string;
  badge: string;
  subastas: SubastaFeedItem[];
  verTodasHref?: string;
  verTodasLabel?: string;
};

/**
 * Sección reutilizable de la landing que muestra un grid de SubastaCards.
 * Se oculta automáticamente si hay menos de 2 subastas.
 */
export function SubastasShowcase({
  titulo,
  subtitulo,
  badge,
  subastas,
  verTodasHref = '/subastas',
  verTodasLabel = 'Ver todas',
}: SubastasShowcaseProps) {
  if (subastas.length < 2) {
    return null;
  }

  return (
    <section className="py-12 sm:py-16">
      <div className="container-shell">
        {/* Header de sección */}
        <div className="flex items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-remata-ink px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
              {badge}
            </span>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-remata-ink sm:text-3xl">
              {titulo}
            </h2>
            <p className="mt-1 text-sm text-remata-stone">
              {subtitulo}
            </p>
          </div>

          <Link
            href={verTodasHref as Route}
            className="hidden shrink-0 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-4 py-2 text-xs font-semibold text-remata-ink transition-all hover:border-remata-orange/40 hover:text-remata-orange sm:inline-flex"
          >
            {verTodasLabel}
            <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>

        {/* Grid de cards */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:mt-8 sm:grid-cols-3 lg:grid-cols-4 xl:gap-4">
          {subastas.map((subasta) => (
            <SubastaCard key={subasta.id} subasta={subasta} />
          ))}
        </div>

        {/* CTA móvil — visible solo en mobile */}
        <div className="mt-6 text-center sm:hidden">
          <Link
            href={verTodasHref as Route}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-remata-orange"
          >
            {verTodasLabel}
            <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
