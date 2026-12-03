import { Shield, Truck, Star, Clock } from 'lucide-react';
import type { ElementType } from 'react';

type Diferenciador = {
  icono: ElementType;
  titulo: string;
  descripcion: string;
  vs: string;
};

const DIFERENCIADORES: Diferenciador[] = [
  {
    icono: Shield,
    titulo: 'Pago protegido',
    descripcion:
      'Tu plata queda retenida hasta que confirmés la entrega. Si algo falla, te la devolvemos.',
    vs: 'Marketplace: pagás adelantado y rezás',
  },
  {
    icono: Truck,
    titulo: 'Delivery coordinado',
    descripcion:
      'Yango lleva el producto a tu puerta. Sin coordinar puntos de encuentro ni arriesgar encuentros con desconocidos.',
    vs: 'Marketplace: "nos vemos en el Cristo"',
  },
  {
    icono: Star,
    titulo: 'Reputación verificada',
    descripcion:
      'Cada vendedor tiene calificación real basada en transacciones completadas. Sabés con quién tratás.',
    vs: 'Marketplace: perfil falso con 2 fotos',
  },
  {
    icono: Clock,
    titulo: 'Subastas en tiempo real',
    descripcion:
      'Pujas en vivo con timer. El precio lo pone el mercado — justo para el comprador, rentable para el vendedor.',
    vs: 'Marketplace: "¿cuánto es lo menos?"',
  },
];

export function PorQueRemata() {
  return (
    <section className="relative overflow-hidden py-16 sm:py-24">
      {/* Fondo sutil */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-remata-sand/40 to-transparent" />

      <div className="container-shell relative">
        {/* Header */}
        <div className="mx-auto max-w-2xl text-center">
          <div className="eyebrow mx-auto w-fit">La diferencia</div>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-remata-ink sm:text-4xl">
            Esto no es otro Marketplace
          </h2>
          <p className="mt-3 text-base text-remata-stone">
            Cada feature existe para resolver un problema real del comercio en Bolivia.
          </p>
        </div>

        {/* Grid */}
        <div className="mx-auto mt-12 grid max-w-4xl gap-5 sm:mt-16 sm:grid-cols-2 sm:gap-6">
          {DIFERENCIADORES.map((item) => (
            <div
              key={item.titulo}
              className="group rounded-2xl border border-black/[0.06] bg-white p-6 transition-all duration-300 hover:border-remata-orange/30 hover:shadow-[0_12px_40px_rgba(255,92,26,0.08)]"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-remata-peach text-remata-orange transition-colors group-hover:bg-remata-orange group-hover:text-white">
                <item.icono size={20} strokeWidth={2.5} />
              </div>

              <h3 className="mt-4 text-base font-bold text-remata-ink">
                {item.titulo}
              </h3>

              <p className="mt-2 text-sm leading-relaxed text-remata-stone">
                {item.descripcion}
              </p>

              {/* Comparación directa */}
              <div className="mt-3 rounded-lg bg-remata-sand/60 px-3 py-2">
                <p className="text-xs text-remata-stone/80">
                  <span className="font-semibold text-remata-stone">vs.</span>{' '}
                  {item.vs}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
