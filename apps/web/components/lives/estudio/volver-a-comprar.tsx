'use client';

import { useRef, useState } from 'react';
import type { SinRecompra } from '@/lib/lives/estudio/types';
import styles from './estudio.module.css';

/** Quienes soltaron un producto o dejaron vencer el pago, con la opción de dejarlos comprar otra vez. */
export function VolverAComprar({ personas, permitir }: {
  personas: SinRecompra[];
  permitir(reservaId: string): Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const [enviando, setEnviando] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [voz, setVoz] = useState('');
  const titulo = useRef<HTMLHeadingElement>(null);

  async function enviar(p: SinRecompra) {
    if (enviando) return;
    setEnviando(p.id);
    setError('');
    setVoz('');
    const r = await permitir(p.id);
    setEnviando(null);
    if (!r.ok) return setError(r.error);
    setVoz(`${p.compradorNombre} ya puede volver a comprar ${p.titulo}.`);
    titulo.current?.focus();
  }

  return <>
    {personas.length > 0 && <section className={styles.bloque} aria-labelledby="volver-a-comprar">
      <h3 id="volver-a-comprar" ref={titulo} tabIndex={-1}>No pueden volver a comprar ({personas.length})</h3>
      <ul className={`${styles.lista} ${styles.sinRecompra}`}>
        {personas.map((p) => <li key={p.id} className={styles.fila}>
          <div>
            <b>{p.compradorNombre}</b>
            <p className={styles.meta}>{p.estado === 'liberada' ? 'Canceló' : 'No pagó a tiempo'}: {p.titulo}</p>
          </div>
          <button type="button" className={`${styles.btn} ${styles.sec}`} disabled={enviando !== null}
            aria-label={`Dejar que ${p.compradorNombre} vuelva a comprar ${p.titulo}`} onClick={() => void enviar(p)}>
            Dejar que vuelva a comprar
          </button>
        </li>)}
      </ul>
    </section>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <p role="status" className={voz ? styles.aviso : styles.sr}>{voz}</p>
  </>;
}
