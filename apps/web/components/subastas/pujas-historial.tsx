import { fechaBolivia } from '@/lib/fechas';
import { formatPrecio } from '@/lib/subastas/format';
import type { PujaItem } from '@/lib/subastas/types';

type PujasHistorialProps = {
  pujas: PujaItem[];
  userId: string | null;
};

export function PujasHistorial({ pujas, userId }: PujasHistorialProps) {
  if (pujas.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-remata-stone/15 bg-white/50 px-4 py-8 text-center">
        <p className="text-sm text-remata-stone">
          Todavía no hay pujas. ¡Sé el primero!
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-black/[0.06] bg-white p-4">
      <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-remata-stone">
        Historial de pujas
      </h3>

      <div className="flex flex-col gap-1.5">
        {pujas.map((puja, index) => {
          const esMia = userId === puja.compradorId;
          const esGanadora = index === 0;
          const hora = fechaBolivia(puja.creadaEn, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

          return (
            <div
              key={puja.id}
              className={`
                flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs
                ${esGanadora
                  ? 'bg-remata-peach/60 font-semibold text-remata-orange'
                  : 'text-remata-stone'
                }
                ${esMia ? 'ring-1 ring-remata-orange/20' : ''}
              `}
            >
              <span className="flex items-center gap-1.5">
                {esGanadora && <span>👑</span>}
                {esMia ? 'Vos' : puja.compradorNombre}
              </span>
              <span className="flex items-center gap-2">
                <span className="font-semibold tabular-nums text-remata-ink">
                  {formatPrecio(puja.monto)}
                </span>
                <span className="text-remata-stone/60">{hora}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
