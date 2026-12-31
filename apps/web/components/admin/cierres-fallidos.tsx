import Link from 'next/link';
import type { CierreFallido } from '@/lib/admin/consultas';
import { fechaBolivia } from '@/lib/fechas';

const hora = (fecha: string) =>
  fechaBolivia(fecha, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Null: no se pudieron cargar. */
export function CierresFallidos({ cierres }: { cierres: CierreFallido[] | null }) {
  if (cierres && !cierres.length) return null;
  return (
    <section aria-labelledby="cierres">
      <h2 id="cierres" className="text-xl font-bold">Subastas que no se pudieron cerrar</h2>
      {!cierres ? <p role="alert">No pudimos cargar los cierres con falla.</p> : (
        <>
          <p>Terminó el tiempo pero el cierre dio error. Se vuelve a intentar solo; si sigue apareciendo, pasale el código a quien mantiene la página.</p>
          {cierres.map((c) => (
            <article key={c.subasta_id} className="break-words border-b border-remata-stone/20 py-4">
              <Link className="inline-flex min-h-11 items-center font-bold underline" href={`/subastas/${c.subasta_id}`}>{c.titulo}</Link>
              <p>Intentos: {c.intentos} · Último: {hora(c.ultimo_intento_en)} · Próximo: {hora(c.proximo_intento_en)}</p>
              <small>Código: {c.codigo}{c.restriccion && ` · ${c.restriccion}`}</small>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
