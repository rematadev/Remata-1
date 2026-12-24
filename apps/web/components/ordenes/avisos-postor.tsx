import Link from 'next/link';
import type { Route } from 'next';
import { marcarAvisoLeido } from '@/lib/subastas/actions-avisos';
import type { AvisoPostor } from '@/lib/subastas/types';

export function AvisosPostor({ avisos, tab }: { avisos: AvisoPostor[] | null; tab: string }) {
  if (!avisos) {
    return (
      <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
        No pudimos cargar tus avisos. Volvé a cargar la página.
      </p>
    );
  }
  if (avisos.length === 0) return null;

  return (
    <section aria-labelledby="avisos-titulo" className="mt-6">
      <h2 id="avisos-titulo" className="text-sm font-bold text-remata-ink">Avisos</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {avisos.map((aviso) => (
          <li key={aviso.id} className="rounded-xl border border-remata-orange/20 bg-remata-peach/30 p-4">
            <p className="break-words text-sm text-remata-ink">{aviso.mensaje}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <form action={marcarAvisoLeido}>
                <input type="hidden" name="avisoId" value={aviso.id} />
                <input type="hidden" name="tab" value={tab} />
                <button type="submit" className="button-secondary min-h-11 text-xs">Marcar como leído</button>
              </form>
              <Link href={`/subastas/${aviso.subastaId}` as Route} className="inline-flex min-h-11 items-center text-xs font-semibold text-remata-ink underline">
                Ver subasta
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
