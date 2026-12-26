import type { Devolucion } from '@/lib/pagos/types';
import { formatPrecioCentavos } from '@/lib/subastas/format';

export function Devoluciones({ lista }: { lista: Devolucion[] }) {
  if (!lista.length) return null;
  return (
    <section aria-label="Devoluciones" className="mt-4 flex flex-col gap-2 rounded-2xl border-2 border-remata-accent bg-white p-4">
      {lista.map((d) => {
        const monto = formatPrecioCentavos(d.monto, d.moneda);
        return (
          <p key={d.pagoId} className="text-sm font-semibold text-remata-ink [overflow-wrap:anywhere]">
            {d.estado === 'a_devolver'
              ? `Tu pago de ${d.titulo} llegó tarde. Te devolvemos los ${monto} completos.`
              : `Ya te devolvimos los ${monto} de ${d.titulo}.`}
          </p>
        );
      })}
    </section>
  );
}
