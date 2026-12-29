import type { Responsable } from '@/lib/legales/responsable';
import { seccionesVisibles, type Documento } from '@/lib/legales/textos';

export function PaginaLegal({ documento, responsable, pagos }: { documento: Documento; responsable: Responsable; pagos: boolean }) {
  return (
    <main className="container-shell py-8 sm:py-12">
      <article className="mx-auto max-w-2xl [overflow-wrap:anywhere]">
        <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">{documento.titulo}</h1>
        {seccionesVisibles(documento, pagos).map((seccion) => (
          <section key={seccion.titulo} className="mt-6">
            <h2 className="text-base font-bold text-remata-ink">{seccion.titulo}</h2>
            {seccion.parrafos.map((parrafo) => (
              <p key={parrafo} className="mt-2 text-sm leading-relaxed text-remata-stone">{parrafo}</p>
            ))}
          </section>
        ))}
        <section className="mt-6">
          <h2 className="text-base font-bold text-remata-ink">Responsable</h2>
          <p className="mt-2 text-sm leading-relaxed text-remata-stone">
            {responsable.nombre} · NIT {responsable.nit} · {responsable.direccion} · {responsable.contacto}
          </p>
        </section>
      </article>
    </main>
  );
}
