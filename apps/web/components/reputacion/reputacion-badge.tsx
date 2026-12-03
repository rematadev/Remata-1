import { INSIGNIA_CONFIG } from '@/lib/subastas/types';
import type { InsigniaVendedor } from '@/lib/subastas/types';

type ReputacionBadgeProps = {
  insignia: InsigniaVendedor;
  esVerificado: boolean;
  promedioCalificacion: number | null;
  totalCalificaciones: number;
  /** Variante compacta para cards, o completa para tienda/perfil */
  variante?: 'compacta' | 'completa';
};

export function ReputacionBadge({
  insignia,
  esVerificado,
  promedioCalificacion,
  totalCalificaciones,
  variante = 'compacta',
}: ReputacionBadgeProps) {
  const config = INSIGNIA_CONFIG[insignia];

  if (variante === 'compacta') {
    return (
      <div className="flex items-center gap-1.5">
        {/* Verificado */}
        {esVerificado && (
          <span
            className="flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700"
            title="Vendedor verificado: 5+ ventas, rating ≥ 4.0, sin disputas"
          >
            <svg viewBox="0 0 16 16" fill="currentColor" className="h-2.5 w-2.5">
              <path fillRule="evenodd" d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0Zm3.78 5.22a.75.75 0 0 0-1.06 0L7 8.94 5.28 7.22a.75.75 0 1 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.06 0l4.25-4.25a.75.75 0 0 0 0-1.06Z" />
            </svg>
            Verificado
          </span>
        )}

        {/* Rating si tiene */}
        {promedioCalificacion !== null && (
          <span className="flex items-center gap-0.5 text-[10px] font-semibold text-amber-600">
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-2.5 w-2.5 text-amber-400">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z" />
            </svg>
            {promedioCalificacion}
          </span>
        )}

        {/* Insignia si no es 'nuevo' */}
        {insignia !== 'nuevo' && (
          <span
            className="text-[10px]"
            title={config.label}
          >
            {config.icono}
          </span>
        )}
      </div>
    );
  }

  // Variante completa — para tienda y perfil
  return (
    <div className="flex flex-col gap-3">
      {/* Fila principal: insignia + verificación */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Insignia */}
        <span
          className={`
            inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold
            ${insignia === 'elite' ? 'bg-gradient-to-r from-amber-100 to-amber-50 text-amber-800' : ''}
            ${insignia === 'premium' ? 'bg-violet-50 text-violet-700' : ''}
            ${insignia === 'destacado' ? 'bg-orange-50 text-orange-700' : ''}
            ${insignia === 'activo' ? 'bg-blue-50 text-blue-700' : ''}
            ${insignia === 'nuevo' ? 'bg-remata-sand text-remata-stone' : ''}
          `}
        >
          {config.icono} {config.label}
        </span>

        {/* Verificado */}
        {esVerificado && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
            <svg viewBox="0 0 16 16" fill="currentColor" className="h-3 w-3">
              <path fillRule="evenodd" d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0Zm3.78 5.22a.75.75 0 0 0-1.06 0L7 8.94 5.28 7.22a.75.75 0 1 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.06 0l4.25-4.25a.75.75 0 0 0 0-1.06Z" />
            </svg>
            Verificado
          </span>
        )}
      </div>

      {/* Rating grande */}
      <div className="flex items-center gap-3">
        {/* Estrellas visuales */}
        <div className="flex gap-0.5">
          {[1, 2, 3, 4, 5].map((i) => {
            const llena = promedioCalificacion !== null && i <= Math.round(promedioCalificacion);
            return (
              <svg
                key={i}
                viewBox="0 0 24 24"
                fill={llena ? 'currentColor' : 'none'}
                stroke="currentColor"
                strokeWidth={llena ? 0 : 1.5}
                className={`h-5 w-5 ${llena ? 'text-amber-400' : 'text-remata-sand'}`}
              >
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z" />
              </svg>
            );
          })}
        </div>

        {/* Números */}
        <div className="flex items-baseline gap-1">
          {promedioCalificacion !== null ? (
            <>
              <span className="text-lg font-extrabold text-remata-ink">
                {promedioCalificacion}
              </span>
              <span className="text-xs text-remata-stone">
                / 5
              </span>
            </>
          ) : (
            <span className="text-xs text-remata-stone">Sin calificaciones</span>
          )}
        </div>

        <span className="text-xs text-remata-stone">
          ({totalCalificaciones} {totalCalificaciones === 1 ? 'reseña' : 'reseñas'})
        </span>
      </div>
    </div>
  );
}
