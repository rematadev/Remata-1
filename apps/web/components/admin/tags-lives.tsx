'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ConfirmarAccion } from '@/components/moderacion/confirmar-accion';
import type { LiveConTags } from '@/lib/admin/consultas';
import { TITULO_PAGINA } from '@/lib/admin/secciones';

type Elegido = { liveId: string; titulo: string; clave: string; tag: string };

/** Null: no se pudieron cargar. */
export function TagsLives({ lives }: { lives: LiveConTags[] | null }) {
  const [elegido, setElegido] = useState<Elegido | null>(null);
  const [hecho, setHecho] = useState('');
  const encabezado = useRef<HTMLHeadingElement>(null);
  const router = useRouter();

  function quitado(tag: string) {
    setHecho(`Quitamos el tag “${tag}”.`);
    setElegido(null);
    // El botón que abrió el diálogo desaparece: el foco va al título de la sección.
    setTimeout(() => encabezado.current?.focus());
  }

  return (
    <section aria-labelledby="tags-lives">
      <h1 id="tags-lives" ref={encabezado} tabIndex={-1} className={TITULO_PAGINA}>Tags de lives</h1>
      <p role="status">{hecho}</p>
      {!lives ? <p role="alert">No pudimos cargar los tags.</p> : !lives.length ? <p>No hay lives al aire con tags.</p> : (
        lives.map((live) => (
          <article key={live.live_id} className="break-words border-b border-remata-stone/20 py-4">
            <strong>{live.titulo}</strong> · {live.vendedor}
            <ul className="mt-2 space-y-2">
              {live.tags.map(({ clave, tag }) => (
                <li key={clave} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0">#{tag}</span>
                  <button type="button" className="min-h-11 min-w-11 rounded-xl border border-remata-stone/30 bg-white px-4 font-bold"
                    aria-label={`Quitar el tag ${tag} del live ${live.titulo}`}
                    onClick={() => { setHecho(''); setElegido({ liveId: live.live_id, titulo: live.titulo, clave, tag }); }}>
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          </article>
        ))
      )}
      {elegido && (
        <ConfirmarAccion titulo={`¿Quitar el tag “${elegido.tag}”?`}
          intro={`Se quita del live “${elegido.titulo}” y no se puede volver a poner en ese live.`}
          quien="El vendedor" si="Sí, quitar"
          pedir={() => ({ tipo: 'tag', id: elegido.liveId, clave: elegido.clave })}
          onCerrar={() => setElegido(null)} onHecho={() => quitado(elegido.tag)} onRefrescar={() => router.refresh()} />
      )}
    </section>
  );
}
