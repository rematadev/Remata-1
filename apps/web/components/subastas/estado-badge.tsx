import { ETIQUETA_PAUSA } from '@/lib/subastas/pausa';

/** Reemplaza a la cuenta regresiva cuando la subasta no corre. */
export function EstadoBadge({ estado }: { estado: 'pausada' | 'cancelada' }) {
  return (
    <span className="inline-flex rounded-full bg-remata-ink px-2.5 py-1 text-xs font-bold text-white">
      {estado === 'pausada' ? ETIQUETA_PAUSA : 'Cancelada'}
    </span>
  );
}
