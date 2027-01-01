import Link from 'next/link';
import { seccionesDe, TITULO_PAGINA, type Nivel, type SeccionId } from '@/lib/admin/secciones';

/** `numeros`: lo que está pendiente en cada sección; sin número no se muestra ninguno. */
export function InicioPanel({ niveles, numeros = {} }: { niveles: Nivel[]; numeros?: Partial<Record<SeccionId, number>> }) {
  return (
    <main className="container-shell flex flex-col gap-4 py-6 text-remata-ink">
      <h1 className={TITULO_PAGINA}>Inicio</h1>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {seccionesDe(niveles).filter((s) => s.id !== 'inicio').map(({ id, href, titulo, detalle }) => (
          <li key={id}>
            <Link href={href} className="flex h-full min-h-28 flex-col gap-1 rounded-2xl border border-remata-line p-4 hover:border-remata-secondary">
              {!!numeros[id] && <span className="text-4xl font-bold tabular-nums">{numeros[id]}</span>}
              <span className="font-bold">{titulo}</span>
              <span className="text-sm text-remata-secondary">{detalle}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
