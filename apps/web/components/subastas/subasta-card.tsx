import Image from 'next/image';
import Link from 'next/link';
import { formatPrecio } from '@/lib/subastas/format';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { SubastaFeedItem } from '@/lib/subastas/types';
import { CountdownTimer } from './countdown-timer';
import { EstadoBadge } from './estado-badge';
import { ReputacionBadge } from '@/components/reputacion/reputacion-badge';

type SubastaCardProps = {
  subasta: SubastaFeedItem;
};

export function SubastaCard({ subasta }: SubastaCardProps) {
  const { producto, vendedor } = subasta;
  const primeraFoto = producto.fotos[0];

  return (
    <Link
      href={`/subastas/${subasta.id}`}
      className="auction-card group flex flex-col"
    >
      {/* Imagen */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-remata-sand">
        {primeraFoto ? (
          <Image
            src={primeraFoto}
            alt={producto.titulo}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-3xl text-remata-stone/30">
            📦
          </div>
        )}

        {/* Timer flotante */}
        <div className="absolute right-2 top-2">
          {subasta.estado === 'pausada' || subasta.estado === 'cancelada' ? (
            <EstadoBadge estado={subasta.estado} />
          ) : (
            <CountdownTimer finalizaEn={subasta.finalizaEn} />
          )}
        </div>

        {/* Badge de pujas */}
        {subasta.totalPujas > 0 && (
          <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-remata-ink px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
            <span className="text-remata-orange">🔥</span>
            {subasta.totalPujas} {subasta.totalPujas === 1 ? 'puja' : 'pujas'}
          </div>
        )}
      </div>

      {/* Contenido */}
      <div className="flex flex-1 flex-col gap-2 p-3.5">
        {/* Título */}
        <h3 className="line-clamp-2 text-sm font-medium leading-snug text-remata-ink group-hover:text-remata-orange transition-colors">
          {producto.titulo}
        </h3>

        {/* Condición */}
        <div className="flex flex-wrap gap-1.5">
          <span className="inline-flex w-fit rounded-full bg-remata-sand px-2.5 py-0.5 text-xs font-medium text-remata-stone">
            {CONDICION_LABELS[producto.condicion]}
          </span>
          {subasta.envioGratis && (subasta.estado === 'programada' || subasta.estado === 'activa') && (
            <span className="inline-flex w-fit rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              Envío gratis
            </span>
          )}
        </div>

        {/* Precio + vendedor */}
        <div className="mt-auto flex flex-wrap items-end justify-between gap-2 rounded-lg bg-remata-surface-ice p-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-remata-stone">
              Precio actual
            </p>
            <p
              className="text-lg font-bold tracking-tight text-remata-orange"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {formatPrecio(subasta.precioActual)}
            </p>
          </div>

          <div className="flex min-w-0 max-w-full flex-col items-end gap-0.5">
            {vendedor.reputacion && (
              <ReputacionBadge
                insignia={vendedor.reputacion.insignia}
                esVerificado={vendedor.reputacion.esVerificado}
                promedioCalificacion={vendedor.reputacion.promedioCalificacion}
                totalCalificaciones={vendedor.reputacion.totalCalificaciones}
                variante="compacta"
              />
            )}
            <p className="max-w-full truncate text-xs text-remata-stone">
              {vendedor.tiendaSlug ? `@${vendedor.tiendaSlug}` : vendedor.nombreCompleto}
            </p>
          </div>
        </div>
      </div>
    </Link>
  );
}
