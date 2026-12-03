import type { CalificacionItem } from '@/lib/subastas/types';

type CalificacionesListProps = {
  calificaciones: CalificacionItem[];
  /** Mostrar título del producto en cada review */
  mostrarProducto?: boolean;
};

export function CalificacionesList({ calificaciones, mostrarProducto = true }: CalificacionesListProps) {
  if (calificaciones.length === 0) {
    return (
      <div className="py-8 text-center">
        <p className="text-3xl">💬</p>
        <p className="mt-2 text-sm font-semibold text-remata-ink">
          Todavía no hay reseñas
        </p>
        <p className="mt-1 text-xs text-remata-stone">
          Las reseñas aparecen cuando los compradores califican al vendedor después de una compra.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col divide-y divide-black/[0.04]">
      {calificaciones.map((cal) => (
        <CalificacionCard
          key={cal.id}
          calificacion={cal}
          mostrarProducto={mostrarProducto}
        />
      ))}
    </div>
  );
}

function CalificacionCard({
  calificacion,
  mostrarProducto,
}: {
  calificacion: CalificacionItem;
  mostrarProducto: boolean;
}) {
  const fecha = new Date(calificacion.creadaEn);
  const fechaRelativa = formatFechaRelativa(fecha);

  return (
    <div className="flex gap-3 py-4 first:pt-0 last:pb-0">
      {/* Avatar */}
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-remata-sand text-xs font-bold text-remata-stone">
        {calificacion.autorNombre.charAt(0).toUpperCase()}
      </div>

      <div className="min-w-0 flex-1">
        {/* Header: nombre + fecha */}
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold text-remata-ink">
            {calificacion.autorNombre}
          </span>
          <time
            dateTime={fecha.toISOString()}
            className="shrink-0 text-[10px] text-remata-stone"
            title={fecha.toLocaleDateString('es-BO', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          >
            {fechaRelativa}
          </time>
        </div>

        {/* Estrellas */}
        <div className="mt-0.5 flex gap-0.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <svg
              key={i}
              viewBox="0 0 24 24"
              fill={i <= calificacion.puntaje ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth={i <= calificacion.puntaje ? 0 : 1.5}
              className={`h-3.5 w-3.5 ${i <= calificacion.puntaje ? 'text-amber-400' : 'text-remata-sand'}`}
            >
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z" />
            </svg>
          ))}
        </div>

        {/* Producto (si corresponde) */}
        {mostrarProducto && calificacion.productoTitulo && (
          <p className="mt-1 text-[10px] text-remata-stone">
            Compró: {calificacion.productoTitulo}
          </p>
        )}

        {/* Comentario */}
        {calificacion.comentario && (
          <p className="mt-1.5 text-xs leading-relaxed text-remata-ink/80">
            {calificacion.comentario}
          </p>
        )}
      </div>
    </div>
  );
}

/** Formatea fecha relativa: "Hace 2h", "Hace 3 días", "15 mar 2026" */
function formatFechaRelativa(fecha: Date): string {
  const ahora = Date.now();
  const diff = ahora - fecha.getTime();

  const minutos = Math.floor(diff / (1000 * 60));
  const horas = Math.floor(diff / (1000 * 60 * 60));
  const dias = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (minutos < 60) return `Hace ${Math.max(1, minutos)}m`;
  if (horas < 24) return `Hace ${horas}h`;
  if (dias < 7) return `Hace ${dias}d`;
  if (dias < 30) return `Hace ${Math.floor(dias / 7)} sem`;

  return fecha.toLocaleDateString('es-BO', {
    day: 'numeric',
    month: 'short',
    year: fecha.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}
