import Link from 'next/link';
import { hrefFeedCategoria } from './atajos-categorias';
import { HeroSearch } from './hero-search';

const CATEGORIAS_RAPIDAS = [
  { nombre: 'Electrónica', href: hrefFeedCategoria('electronica') },
  { nombre: 'Vehículos', href: hrefFeedCategoria('vehiculos') },
  { nombre: 'Hogar', href: hrefFeedCategoria('hogar') },
  { nombre: 'Deportes', href: hrefFeedCategoria('deportes') },
  { nombre: 'Gaming', href: hrefFeedCategoria('electronica', 'electronica-consolas') },
] as const;

export function Hero() {
  return (
    <section className="relative overflow-hidden pb-10 pt-8 sm:pb-14 sm:pt-12">
      {/* Glow decorativo */}
      <div className="pointer-events-none absolute -right-32 -top-32 h-[400px] w-[400px] rounded-full bg-remata-orange/10 blur-[120px]" />

      <div className="container-shell relative">
        <div className="mx-auto max-w-2xl text-center">
          {/* Eyebrow */}
          <div className="eyebrow mx-auto w-fit text-sm">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Subastas en vivo — Santa Cruz
          </div>

          {/* Título — compacto, directo */}
          <h1 className="mt-5 text-3xl font-extrabold leading-[1.15] tracking-tight text-remata-ink sm:text-4xl md:text-5xl">
            Encontrá ofertas{' '}
            <span className="relative inline-block">
              <span className="relative z-10 text-remata-orange">increíbles</span>
              <span className="absolute -bottom-1 left-0 right-0 h-2.5 rounded-full bg-remata-peach sm:h-3" />
            </span>
            {' '}en Bolivia
          </h1>

          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-remata-stone sm:text-base">
            Subastas en tiempo real con pago protegido y entrega garantizada.
            Nada de &quot;te deposito y confío&quot;.
          </p>

          {/* Barra de búsqueda — protagonista */}
          <div className="mt-6 sm:mt-8">
            <HeroSearch />
          </div>

          {/* Categorías rápidas */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="text-sm text-remata-secondary">Popular:</span>
            {CATEGORIAS_RAPIDAS.map((cat) => (
              <Link
                key={cat.nombre}
                href={cat.href}
                className="rounded-full border border-black/[0.06] bg-white px-3 py-1 text-sm font-medium text-remata-stone transition-all hover:border-remata-orange/30 hover:text-remata-orange"
              >
                {cat.nombre}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
