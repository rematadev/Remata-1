import Link from 'next/link';

const CATEGORIAS_DESTACADAS = [
  { icono: '📱', nombre: 'Electrónica', slug: 'electronica' },
  { icono: '👗', nombre: 'Ropa y calzado', slug: 'ropa-calzado' },
  { icono: '🏠', nombre: 'Hogar', slug: 'hogar' },
  { icono: '🚗', nombre: 'Vehículos', slug: 'vehiculos' },
  { icono: '🎮', nombre: 'Gaming', slug: 'gaming' },
  { icono: '💍', nombre: 'Accesorios', slug: 'accesorios' },
  { icono: '🔧', nombre: 'Herramientas', slug: 'herramientas' },
  { icono: '📚', nombre: 'Libros y más', slug: 'libros' },
] as const;

export function CategoriasLanding() {
  return (
    <section className="py-16 sm:py-24">
      <div className="container-shell">
        {/* Header */}
        <div className="mx-auto max-w-2xl text-center">
          <div className="eyebrow mx-auto w-fit">Explorá</div>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-remata-ink sm:text-4xl">
            ¿Qué estás buscando?
          </h2>
          <p className="mt-3 text-base text-remata-stone">
            Miles de artículos en subasta y a precio fijo.
          </p>
        </div>

        {/* Grid de categorías */}
        <div className="mx-auto mt-10 grid max-w-3xl grid-cols-2 gap-3 sm:mt-14 sm:grid-cols-4 sm:gap-4">
          {CATEGORIAS_DESTACADAS.map((cat) => (
            <Link
              key={cat.slug}
              href={`/subastas?categoria=${cat.slug}`}
              className="group flex flex-col items-center gap-3 rounded-2xl border border-black/[0.06] bg-white px-4 py-6 transition-all duration-300 hover:border-remata-orange/30 hover:shadow-[0_12px_40px_rgba(255,92,26,0.08)]"
            >
              <span className="text-3xl transition-transform duration-300 group-hover:scale-110">
                {cat.icono}
              </span>
              <span className="text-sm font-semibold text-remata-ink group-hover:text-remata-orange">
                {cat.nombre}
              </span>
            </Link>
          ))}
        </div>

        {/* CTA */}
        <div className="mt-8 text-center">
          <Link
            href="/subastas"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-remata-orange transition-colors hover:text-remata-ink"
          >
            Ver todas las subastas
            <span className="transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
